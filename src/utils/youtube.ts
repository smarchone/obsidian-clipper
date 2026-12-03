// YouTube-specific additions to what Defuddle's YouTube extractor gives us:
// the full video description, the "Ask about this video" chat, and a way to
// leave the transcript out of a clip.

export function isYoutubeVideoUrl(url: string): boolean {
	try {
		const { hostname, pathname, searchParams } = new URL(url);
		const host = hostname.replace(/^(www|m)\./, '');
		if (host === 'youtu.be') return pathname.length > 1;
		if (host !== 'youtube.com') return false;
		return (pathname === '/watch' && searchParams.has('v')) || pathname.startsWith('/shorts/') || pathname.startsWith('/live/');
	} catch {
		return false;
	}
}

function getVideoId(url: string): string {
	try {
		const u = new URL(url);
		if (u.hostname.endsWith('youtu.be')) return u.pathname.slice(1);
		const v = u.searchParams.get('v');
		if (v) return v;
		const match = u.pathname.match(/^\/(?:shorts|live)\/([^/?#]+)/);
		return match ? match[1] : '';
	} catch {
		return '';
	}
}

// Full description text. The ld+json VideoObject has the untruncated text on
// a fresh page load, but YouTube drops it on in-app navigation, so fall back
// to the description panel in the page, which YouTube keeps current.
export function getYoutubeDescription(doc: Document, url: string): string {
	const videoId = getVideoId(url);
	for (const script of Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))) {
		try {
			const data = JSON.parse(script.textContent || '');
			const items = Array.isArray(data) ? data : [data];
			const video = items.find((item: any) => {
				if (item?.['@type'] !== 'VideoObject' || !item.description) return false;
				const id = item['@id'] || item.url || item.embedUrl || '';
				return !videoId || String(id).includes(videoId);
			});
			if (video) return String(video.description).trim();
		} catch {
			// ignore invalid JSON
		}
	}

	const panel = doc.querySelector(
		'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-structured-description"] ytd-text-inline-expander'
	) || doc.querySelector('ytd-watch-metadata #description-inline-expander');
	if (panel) {
		// Prefer the expanded copy when it has been rendered, else the snippet.
		const expanded = panel.querySelector('#expanded');
		const source = expanded && expanded.textContent?.trim() ? expanded : (panel.querySelector('#snippet') || panel);
		return (source.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
	}
	return '';
}

// Defuddle appends the transcript to the end of the video's content, headed by
// <h2>Transcript</h2> (its wrapper's class is stripped). Remove that heading
// and everything after it when the user left the transcript out.
export function stripYoutubeTranscript(contentHtml: string): string {
	const doc = new DOMParser().parseFromString(contentHtml, 'text/html');
	const headings = Array.from(doc.body.querySelectorAll('h2')).filter(h => h.textContent?.trim() === 'Transcript');
	const heading = headings[headings.length - 1];
	if (!heading) return contentHtml;
	let node: Node | null = heading;
	while (node && node !== doc.body) {
		while (node.nextSibling) node.nextSibling.remove();
		const parent: Node | null = node.parentNode;
		if (node === heading) heading.remove();
		node = parent;
	}
	return doc.body.innerHTML;
}

const ASK_PANEL_SELECTORS = [
	'ytd-engagement-panel-section-list-renderer[target-id="PAyouchat"]',
	'ytd-engagement-panel-section-list-renderer[target-id*="youchat" i]',
];

function findAskPanel(doc: Document): Element | null {
	for (const selector of ASK_PANEL_SELECTORS) {
		const panel = doc.querySelector(selector);
		if (panel) return panel;
	}
	// Fall back to matching the panel's title, "Ask about this video".
	for (const panel of Array.from(doc.querySelectorAll('ytd-engagement-panel-section-list-renderer'))) {
		const title = panel.querySelector('#title-text')?.textContent?.trim() || '';
		if (/^ask\b/i.test(title)) return panel;
	}
	return null;
}

// The "Ask about this video" chat as HTML: each question you asked, then
// the answer, in page order. Suggestion chips, prompt cards and the
// disclaimer are left out, and timestamps become links into the video.
// Returns '' when the panel was never opened or holds no conversation. The
// chat exists only in the page (there is no API), so the user has to have
// opened the panel.
export function getYoutubeAskChatHtml(doc: Document, url: string): string {
	const panel = findAskPanel(doc);
	if (!panel) return '';
	const videoId = getVideoId(url);
	const parts: string[] = [];
	const turns = panel.querySelectorAll('yt-chat-user-turn-view-model, you-chat-item-view-model markdown-div');
	for (const turn of Array.from(turns)) {
		if (turn.tagName.toLowerCase() === 'yt-chat-user-turn-view-model') {
			const question = turn.textContent?.trim();
			if (question) parts.push(`<p><strong>You:</strong> ${escapeHtml(question)}</p>`);
		} else {
			const answer = turn.cloneNode(true) as Element;
			answer.querySelectorAll('a[data-time]').forEach(link => {
				const seconds = link.getAttribute('data-time') || '0';
				const label = link.querySelector('span')?.textContent?.trim() || link.textContent?.trim() || seconds;
				const timestamp = doc.createElement('a');
				timestamp.setAttribute('href', videoId
					? `https://www.youtube.com/watch?v=${videoId}&t=${seconds}s`
					: `?t=${seconds}s`);
				timestamp.textContent = label;
				link.replaceWith(timestamp);
			});
			if (answer.textContent?.trim()) {
				parts.push(`<p><strong>Answer:</strong></p>${answer.innerHTML}`);
			}
		}
	}
	return parts.join('\n');
}

function escapeHtml(text: string): string {
	return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
