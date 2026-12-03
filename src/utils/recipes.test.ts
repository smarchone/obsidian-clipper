// @vitest-environment jsdom
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { createMarkdownContent } from 'defuddle/full';
import { DEFAULT_RECIPES, Recipe, recipeMatches, runRecipe, runRecipes, validateRecipe, mergeRecipeVariables } from './recipes';

const url = 'https://www.youtube.com/watch?v=abc';
const toMarkdown = (html: string) => createMarkdownContent(html, url);
const youtubeAsk = DEFAULT_RECIPES.find(r => r.id === 'youtube-ask')!;
const askPanel = readFileSync(join(__dirname, 'fixtures/youtube-ask-panel.html'), 'utf8');
const expectedAskChat = readFileSync(join(__dirname, 'fixtures/youtube-ask-chat.md'), 'utf8').trim();

function docFrom(html: string): Document {
	return new DOMParser().parseFromString(html, 'text/html');
}

const chat = `
	<main id="chat">
		<div class="q">What is <em>dbt</em>?</div>
		<div class="a"><h2>Short answer</h2><p>A SQL modeling tool.</p><button>Copy</button></div>
		<div class="q">And BigQuery?</div>
		<div class="a"><p>Google's data warehouse.</p></div>
		<aside>AI can make mistakes.</aside>
	</main>`;

const chatRecipe: Recipe = {
	id: 'test', name: 'Test chat', triggers: ['https://chat.example/'], variable: 'chat',
	root: '#chat', remove: ['button'],
	turns: [{ selector: '.q', role: 'question' }, { selector: '.a', role: 'answer', label: 'AI' }],
};

describe('YouTube Ask recipe', () => {
	test('gives the same Markdown as before recipes', () => {
		expect(runRecipe(youtubeAsk, docFrom(askPanel), url, toMarkdown)).toBe(expectedAskChat);
	});

	test('gives empty when the panel was never opened', () => {
		expect(runRecipe(youtubeAsk, docFrom('<p>x</p>'), url, toMarkdown)).toBe('');
	});

	test('gives empty when the panel holds no conversation yet', () => {
		const doc = docFrom('<ytd-engagement-panel-section-list-renderer target-id="PAyouchat"><yt-suggested-prompt-view-model>Quiz me</yt-suggested-prompt-view-model></ytd-engagement-panel-section-list-renderer>');
		expect(runRecipe(youtubeAsk, doc, url, toMarkdown)).toBe('');
	});
});

describe('conversation formats', () => {
	const run = (format: Recipe['format']) => runRecipe({ ...chatRecipe, format }, docFrom(chat), 'https://chat.example/1', toMarkdown);

	test('bold (default)', () => {
		expect(runRecipe(chatRecipe, docFrom(chat), 'https://chat.example/1', toMarkdown)).toBe(
			'**You:** What is *dbt*?\n\n**AI:**\n\n## Short answer\n\nA SQL modeling tool.\n\n**You:** And BigQuery?\n\n**AI:**\n\nGoogle\'s data warehouse.'
		);
	});

	test('headings: questions become headings, answer headings move below them', () => {
		expect(run('headings')).toBe(
			'## What is *dbt*?\n\n### Short answer\n\nA SQL modeling tool.\n\n## And BigQuery?\n\nGoogle\'s data warehouse.'
		);
	});

	test('callouts: every line of a turn is inside its callout', () => {
		expect(run('callouts')).toBe(
			'> [!question] You\n> What is *dbt*?\n\n> [!quote] AI\n> ## Short answer\n>\n> A SQL modeling tool.\n\n> [!question] You\n> And BigQuery?\n\n> [!quote] AI\n> Google\'s data warehouse.'
		);
	});

	test('heading-callout', () => {
		expect(run('heading-callout')).toBe(
			'## What is *dbt*?\n\n> [!quote] AI\n> ### Short answer\n>\n> A SQL modeling tool.\n\n## And BigQuery?\n\n> [!quote] AI\n> Google\'s data warehouse.'
		);
	});

	test('a multi-line question stays one heading', () => {
		const doc = docFrom('<main id="chat"><div class="q"><p>First line</p><p>second line</p></div></main>');
		expect(runRecipe({ ...chatRecipe, format: 'headings' }, doc, 'https://chat.example/1', toMarkdown)).toBe('## First line second line');
	});
});

describe('content recipes (no turns)', () => {
	test('returns the cleaned root as Markdown', () => {
		const recipe: Recipe = { id: 'a', name: 'Article', triggers: ['https://news.example/'], variable: 'article', root: 'article', remove: ['.ad'] };
		const doc = docFrom('<nav>Menu</nav><article><h2>Title</h2><p>Body</p><div class="ad">Buy now</div></article>');
		expect(runRecipe(recipe, doc, 'https://news.example/1', toMarkdown)).toBe('## Title\n\nBody');
	});
});

describe('links', () => {
	test('fills {{param:}} and {{attr:}} and resolves relative links', () => {
		const recipe: Recipe = {
			id: 'l', name: 'Links', triggers: ['https://site.example/'], variable: 'out', root: 'main',
			links: [{ selector: 'span[data-page]', href: '/read?id={{param:id}}&page={{attr:data-page}}' }],
		};
		const doc = docFrom('<main><p>See <span data-page="7">page 7</span>.</p></main>');
		expect(runRecipe(recipe, doc, 'https://site.example/doc?id=42', toMarkdown)).toBe('See [page 7](https://site.example/read?id=42&page=7).');
	});
});

describe('matching', () => {
	test('URL prefix and regex triggers', () => {
		expect(recipeMatches(chatRecipe, 'https://chat.example/1')).toBe(true);
		expect(recipeMatches(chatRecipe, 'https://other.example/')).toBe(false);
		expect(recipeMatches({ ...chatRecipe, triggers: ['/google\\.com\\/search.*udm=50/'] }, 'https://www.google.com/search?q=x&udm=50')).toBe(true);
	});

	test('disabled recipes never match', () => {
		expect(recipeMatches({ ...chatRecipe, enabled: false }, 'https://chat.example/1')).toBe(false);
	});

	test('runRecipes fills each matching recipe\'s variable', () => {
		const other: Recipe = { ...chatRecipe, id: 'o', triggers: ['https://elsewhere.example/'], variable: 'other' };
		expect(runRecipes([chatRecipe, other], docFrom(chat), 'https://chat.example/1', toMarkdown)).toEqual({
			chat: expect.stringContaining('**You:** What is *dbt*?'),
		});
	});
});

describe('validateRecipe', () => {
	test('the default recipes are valid', () => {
		for (const recipe of DEFAULT_RECIPES) expect(validateRecipe(recipe)).toEqual([]);
	});

	test('reports what is wrong', () => {
		const errors = validateRecipe({ name: 'x', triggers: ['/[/'], variable: '1bad', root: 'div[', turns: [{ selector: 'p', role: 'user' }], format: 'fancy' });
		expect(errors.join('\n')).toMatch(/not a valid regex/);
		expect(errors.join('\n')).toMatch(/"variable"/);
		expect(errors.join('\n')).toMatch(/not a valid CSS selector/);
		expect(errors.join('\n')).toMatch(/"role"/);
		expect(errors.join('\n')).toMatch(/"format"/);
	});
});

describe('mergeRecipeVariables', () => {
	test('a result replaces a built-in variable only when it found something', () => {
		const target: Record<string, string> = { transcript: 'old' };
		mergeRecipeVariables(target, { content: '', transcript: '', askChat: '', summary: 'text' });
		expect(target).toEqual({ transcript: 'old', askChat: '', summary: 'text' });
		mergeRecipeVariables(target, { content: 'new body' });
		expect(target.content).toBe('new body');
	});
});
