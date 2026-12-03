// @vitest-environment jsdom
import { describe, test, expect } from 'vitest';
import { isYoutubeVideoUrl, getYoutubeDescription, stripYoutubeTranscript } from './youtube';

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
