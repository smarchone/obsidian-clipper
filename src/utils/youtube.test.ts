// @vitest-environment jsdom
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { createMarkdownContent } from 'defuddle/full';
import { isYoutubeVideoUrl, getYoutubeDescription, stripYoutubeTranscript, getYoutubeAskChatHtml } from './youtube';

function docFrom(html: string): Document {
	return new DOMParser().parseFromString(html, 'text/html');
}

describe('isYoutubeVideoUrl', () => {
	test.each([
		['https://www.youtube.com/watch?v=abc', true],
		['https://m.youtube.com/watch?v=abc', true],
		['https://youtu.be/abc', true],
		['https://www.youtube.com/shorts/abc', true],
		['https://www.youtube.com/', false],
		['https://www.youtube.com/results?search_query=x', false],
		['https://example.com/watch?v=abc', false],
	])('%s → %s', (url, expected) => {
		expect(isYoutubeVideoUrl(url)).toBe(expected);
	});
});

describe('getYoutubeDescription', () => {
	test('uses the full ld+json description for the current video', () => {
		const doc = docFrom(`<script type="application/ld+json">${JSON.stringify({
			'@type': 'VideoObject', '@id': 'https://www.youtube.com/watch?v=abc', description: 'Line one\nLine two',
		})}</script>`);
		expect(getYoutubeDescription(doc, 'https://www.youtube.com/watch?v=abc')).toBe('Line one\nLine two');
	});

	test('ignores ld+json for another video and falls back to the page panel', () => {
		const doc = docFrom(`
			<script type="application/ld+json">${JSON.stringify({ '@type': 'VideoObject', '@id': 'https://www.youtube.com/watch?v=old', description: 'Old video' })}</script>
			<ytd-engagement-panel-section-list-renderer target-id="engagement-panel-structured-description">
				<ytd-text-inline-expander><div id="snippet">New video description</div></ytd-text-inline-expander>
			</ytd-engagement-panel-section-list-renderer>`);
		expect(getYoutubeDescription(doc, 'https://www.youtube.com/watch?v=new')).toBe('New video description');
	});

	test('returns empty when there is no description', () => {
		expect(getYoutubeDescription(docFrom('<p>x</p>'), 'https://www.youtube.com/watch?v=abc')).toBe('');
	});
});

describe('stripYoutubeTranscript', () => {
	test('removes the transcript heading and everything after it', () => {
		const html = '<div><p>Description</p><div><h2>Transcript</h2><p>0:00 · hello</p></div></div>';
		const result = stripYoutubeTranscript(html);
		expect(result).toContain('Description');
		expect(result).not.toContain('Transcript');
		expect(result).not.toContain('hello');
	});

	test('leaves content without a transcript unchanged', () => {
		const html = '<p>Description only</p>';
		expect(stripYoutubeTranscript(html)).toBe(html);
	});
});

describe('getYoutubeAskChatHtml', () => {
	const url = 'https://www.youtube.com/watch?v=abc';
	const panelHtml = readFileSync(join(__dirname, 'fixtures/youtube-ask-panel.html'), 'utf8');

	test('returns empty when the Ask panel was never opened', () => {
		expect(getYoutubeAskChatHtml(docFrom('<p>x</p>'), url)).toBe('');
	});

	test('returns empty when the panel holds no conversation yet', () => {
		const doc = docFrom('<ytd-engagement-panel-section-list-renderer target-id="PAyouchat"><yt-suggested-prompt-view-model>Quiz me</yt-suggested-prompt-view-model></ytd-engagement-panel-section-list-renderer>');
		expect(getYoutubeAskChatHtml(doc, url)).toBe('');
	});

	test('keeps questions and answers in order and drops the controls', () => {
		const md = createMarkdownContent(getYoutubeAskChatHtml(docFrom(panelHtml), url), url);
		const order = ['**You:** Summarize the video', 'George Fraser', 'AGENTS Schema', '**You:** give me executive summary', 'Executive Takeaways', 'For the CEO'];
		const positions = order.map(text => md.indexOf(text));
		expect(positions.every(p => p >= 0)).toBe(true);
		expect([...positions].sort((a, b) => a - b)).toEqual(positions);
		for (const noise of ['Quiz me', 'What is the AGENTS schema?', 'AI can make mistakes', 'Ask a question', 'Thumbs up', 'Ask about this video']) {
			expect(md).not.toContain(noise);
		}
	});

	test('turns timestamps into links into the video', () => {
		const md = createMarkdownContent(getYoutubeAskChatHtml(docFrom(panelHtml), url), url);
		expect(md).toContain('[0:54](https://www.youtube.com/watch?v=abc&t=54s)');
		expect(md).toContain('[1:05](https://www.youtube.com/watch?v=abc&t=65s)');
	});
});
