// Site recipes: rules, kept in settings, for pulling clean content out of a
// particular site. A recipe matches pages by URL, picks a root element,
// removes clutter, rewrites links, and either returns the root as Markdown
// or, when it lists turns, returns a conversation of questions and answers.
// The result goes into the template variable the recipe names.

export type ConversationFormat = 'bold' | 'headings' | 'callouts' | 'heading-callout';

export interface RecipeTurn {
	// Elements holding one question or one answer each.
	selector: string;
	role: 'question' | 'answer';
	// Label shown for this turn. Defaults: "You" for questions, "Answer" for answers.
	label?: string;
}

export interface RecipeLink {
	// Links (or any elements) to replace with a plain link.
	selector: string;
	// Where the new link points. Placeholders: {{url}} (the page URL),
	// {{param:NAME}} (a query parameter of the page URL) and {{attr:NAME}}
	// (an attribute of the matched element). Relative results resolve
	// against the page URL.
	href: string;
}

export interface Recipe {
	id: string;
	name: string;
	enabled?: boolean;
	// Same syntax as template triggers: a URL prefix, or /a regex/.
	triggers: string[];
	// Template variable to fill, without braces: "askChat" gives {{askChat}}.
	variable: string;
	// Element to read from. Defaults to the whole page body.
	root?: string;
	// Elements to drop before reading.
	remove?: string[];
	links?: RecipeLink[];
	// When present, the recipe reads a conversation.
	turns?: RecipeTurn[];
	// How a conversation is laid out in Markdown. Default "bold".
	format?: ConversationFormat;
}

export const DEFAULT_RECIPES: Recipe[] = [
	{
		id: 'youtube-ask',
		name: 'YouTube: Ask about this video',
		enabled: true,
		triggers: ['https://www.youtube.com/watch', 'https://m.youtube.com/watch'],
		variable: 'askChat',
		root: 'ytd-engagement-panel-section-list-renderer[target-id="PAyouchat"]',
		turns: [
			{ selector: 'yt-chat-user-turn-view-model', role: 'question', label: 'You' },
			{ selector: 'you-chat-item-view-model markdown-div', role: 'answer', label: 'Answer' },
		],
		links: [
			{ selector: 'a[data-time]', href: 'https://www.youtube.com/watch?v={{param:v}}&t={{attr:data-time}}s' },
		],
		format: 'bold',
	},
];

const VARIABLE_NAME = /^[A-Za-z][A-Za-z0-9_-]*$/;

// Problems with a recipe that would stop it working, for the settings page.
export function validateRecipe(recipe: unknown): string[] {
	const errors: string[] = [];
	if (typeof recipe !== 'object' || recipe === null || Array.isArray(recipe)) {
		return ['A recipe must be a JSON object.'];
	}
	const r = recipe as Partial<Recipe>;
	if (!r.name || typeof r.name !== 'string') errors.push('"name" is required.');
	if (!Array.isArray(r.triggers) || r.triggers.length === 0 || !r.triggers.every(t => typeof t === 'string' && t.trim())) {
		errors.push('"triggers" must be a list of at least one URL prefix or /regex/.');
	} else {
		for (const trigger of r.triggers) {
			if (isRegexTrigger(trigger)) {
				try {
					new RegExp(trigger.slice(1, -1));
				} catch {
					errors.push(`Trigger ${trigger} is not a valid regex.`);
				}
			}
		}
	}
	if (!r.variable || !VARIABLE_NAME.test(r.variable)) {
		errors.push('"variable" must be a name like askChat (letters, digits, _ or -, starting with a letter).');
	}
	const selectors = [r.root, ...(r.remove || []), ...(r.links || []).map(l => l?.selector), ...(r.turns || []).map(t => t?.selector)];
	for (const selector of selectors) {
		if (selector === undefined) continue;
		if (typeof selector !== 'string' || !isValidSelector(selector)) errors.push(`${JSON.stringify(selector)} is not a valid CSS selector.`);
	}
	if (r.turns !== undefined) {
		if (!Array.isArray(r.turns) || r.turns.length === 0) {
			errors.push('"turns" must be a list of { "selector", "role" } entries.');
		} else if (r.turns.some(t => t?.role !== 'question' && t?.role !== 'answer')) {
			errors.push('Each turn\'s "role" must be "question" or "answer".');
		}
	}
	if (r.links !== undefined && (!Array.isArray(r.links) || r.links.some(l => !l || typeof l.href !== 'string'))) {
		errors.push('"links" must be a list of { "selector", "href" } entries.');
	}
	if (r.format !== undefined && !['bold', 'headings', 'callouts', 'heading-callout'].includes(r.format)) {
		errors.push('"format" must be "bold", "headings", "callouts" or "heading-callout".');
	}
	return errors;
}

function isValidSelector(selector: string): boolean {
	try {
		document.createDocumentFragment().querySelector(selector);
		return true;
	} catch {
		return false;
	}
}

function isRegexTrigger(trigger: string): boolean {
	return trigger.length > 2 && trigger.startsWith('/') && trigger.endsWith('/');
}

export function recipeMatches(recipe: Recipe, url: string): boolean {
	if (recipe.enabled === false) return false;
	return recipe.triggers.some(trigger => {
		if (isRegexTrigger(trigger)) {
			try {
				return new RegExp(trigger.slice(1, -1)).test(url);
			} catch {
				return false;
			}
		}
		return url.startsWith(trigger);
	});
}

// Runs every enabled recipe that matches the page. Returns template
// variables, keyed without braces. A recipe that finds nothing gives ''.
export function runRecipes(recipes: Recipe[], doc: Document, url: string, toMarkdown: (html: string) => string): Record<string, string> {
	const variables: Record<string, string> = {};
	for (const recipe of recipes) {
		if (!recipeMatches(recipe, url)) continue;
		try {
			const value = runRecipe(recipe, doc, url, toMarkdown);
			// Two recipes can fill the same variable: keep the first that found something.
			if (!variables[recipe.variable]) variables[recipe.variable] = value;
		} catch (error) {
			console.error(`[Obsidian Clipper] Recipe "${recipe.name}" failed:`, error);
			variables[recipe.variable] ??= '';
		}
	}
	return variables;
}

// Variables the clipper fills itself. A recipe may take one over, e.g.
// "content" to replace {{content}}, but only when it found something.
const BUILT_IN_VARIABLES = new Set([
	'author', 'content', 'contentHtml', 'selection', 'selectionHtml', 'date', 'time', 'description',
	'domain', 'favicon', 'fullHtml', 'highlights', 'image', 'noteName', 'published', 'site', 'title',
	'url', 'language', 'words', 'transcript', 'videoDescription',
]);

// Adds recipe results to the page's extracted variables. An empty result
// never overwrites a value that is already there or a built-in variable.
export function mergeRecipeVariables(target: Record<string, string>, recipeVariables: Record<string, string>): void {
	for (const [name, value] of Object.entries(recipeVariables)) {
		if (value) {
			target[name] = value;
		} else if (!(name in target) && !BUILT_IN_VARIABLES.has(name)) {
			target[name] = '';
		}
	}
}

export function runRecipe(recipe: Recipe, doc: Document, url: string, toMarkdown: (html: string) => string): string {
	const root = recipe.root ? doc.querySelector(recipe.root) : doc.body;
	if (!root) return '';

	if (!recipe.turns?.length) {
		return toMarkdown(cleanElement(root, recipe, doc, url).innerHTML).trim();
	}

	const format = recipe.format || 'bold';
	const parts: string[] = [];
	const selector = recipe.turns.map(t => t.selector).join(', ');
	for (const element of Array.from(root.querySelectorAll(selector))) {
		// An element inside another matched turn belongs to that turn.
		const parentTurn = element.parentElement?.closest(selector);
		if (parentTurn && root.contains(parentTurn)) continue;
		const turn = recipe.turns.find(t => element.matches(t.selector));
		if (!turn) continue;
		const cleaned = cleanElement(element, recipe, doc, url);
		if (!cleaned.textContent?.trim()) continue;
		if (turn.role === 'answer' && (format === 'headings' || format === 'heading-callout')) {
			demoteHeadings(cleaned, doc);
		}
		const markdown = toMarkdown(cleaned.innerHTML).trim();
		if (!markdown) continue;
		const label = turn.label || (turn.role === 'question' ? 'You' : 'Answer');
		parts.push(formatTurn(turn.role, label, markdown, format));
	}
	return parts.join('\n\n');
}

function cleanElement(element: Element, recipe: Recipe, doc: Document, url: string): Element {
	const clone = element.cloneNode(true) as Element;
	for (const selector of recipe.remove || []) {
		clone.querySelectorAll(selector).forEach(el => el.remove());
	}
	for (const link of recipe.links || []) {
		clone.querySelectorAll(link.selector).forEach(el => {
			const a = doc.createElement('a');
			a.setAttribute('href', resolveHref(fillHref(link.href, el, url), url));
			a.textContent = el.textContent?.trim() || '';
			el.replaceWith(a);
		});
	}
	return clone;
}

function fillHref(template: string, element: Element, url: string): string {
	let params: URLSearchParams;
	try {
		params = new URL(url).searchParams;
	} catch {
		params = new URLSearchParams();
	}
	return template.replace(/\{\{(url|param:[^}]+|attr:[^}]+)\}\}/g, (_, key: string) => {
		if (key === 'url') return url;
		if (key.startsWith('param:')) return encodeURIComponent(params.get(key.slice(6)) || '');
		return encodeURIComponent(element.getAttribute(key.slice(5)) || '');
	});
}

function resolveHref(href: string, base: string): string {
	try {
		return new URL(href, base).href;
	} catch {
		return href;
	}
}

// Keep an answer's own headings below the question's level-2 heading.
function demoteHeadings(element: Element, doc: Document): void {
	element.querySelectorAll('h1, h2').forEach(heading => {
		const h3 = doc.createElement('h3');
		h3.innerHTML = heading.innerHTML;
		heading.replaceWith(h3);
	});
}

function formatTurn(role: RecipeTurn['role'], label: string, markdown: string, format: ConversationFormat): string {
	if (role === 'question') {
		if (format === 'bold') return `**${label}:** ${markdown}`;
		if (format === 'callouts') return callout('question', label, markdown);
		// A heading has to be one line.
		return `## ${markdown.replace(/\s*\n+\s*/g, ' ')}`;
	}
	if (format === 'bold') return `**${label}:**\n\n${markdown}`;
	if (format === 'headings') return markdown;
	return callout('quote', label, markdown);
}

function callout(type: string, title: string, markdown: string): string {
	const body = markdown.split('\n').map(line => (line ? `> ${line}` : '>')).join('\n');
	return `> [!${type}] ${title}\n${body}`;
}
