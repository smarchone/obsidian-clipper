// The Recipes section of the settings page: list, turn on and off, edit as
// JSON, add, delete, import and export site recipes.

import { Recipe, validateRecipe } from '../utils/recipes';
import { loadRecipes, saveRecipes } from '../utils/recipe-storage';
import { saveFile } from '../utils/file-utils';
import { getMessage } from '../utils/i18n';
import { initializeToggles } from '../utils/ui-utils';

let recipes: Recipe[] = [];
let initialized = false;

const NEW_RECIPE: Omit<Recipe, 'id'> = {
	name: 'New recipe',
	enabled: true,
	triggers: ['https://example.com/'],
	variable: 'myRecipe',
	root: 'main',
	remove: ['button', 'nav'],
	turns: [
		{ selector: '.question', role: 'question', label: 'You' },
		{ selector: '.answer', role: 'answer', label: 'Answer' },
	],
	format: 'bold',
};

export async function initializeRecipesSettings(): Promise<void> {
	recipes = await loadRecipes();
	renderRecipes();
	if (initialized) return;
	initialized = true;

	document.getElementById('new-recipe-btn')?.addEventListener('click', () => {
		const recipe: Recipe = { ...NEW_RECIPE, id: newId(), turns: NEW_RECIPE.turns?.map(t => ({ ...t })) };
		recipes.unshift(recipe);
		renderRecipes(recipe.id);
	});

	document.getElementById('export-recipes-btn')?.addEventListener('click', () => {
		saveFile({
			content: JSON.stringify(recipes, null, 2),
			fileName: 'clipper-recipes.json',
			mimeType: 'application/json',
			onError: (error) => console.error('Failed to export recipes:', error),
		});
	});

	const importInput = document.getElementById('import-recipes-input') as HTMLInputElement | null;
	document.getElementById('import-recipes-btn')?.addEventListener('click', () => importInput?.click());
	importInput?.addEventListener('change', async () => {
		const file = importInput.files?.[0];
		importInput.value = '';
		if (!file) return;
		try {
			const count = await importRecipes(await file.text());
			alert(getMessage('recipesImported', String(count)));
		} catch (error) {
			alert(getMessage('recipesImportFailed', error instanceof Error ? error.message : String(error)));
		}
	});
}

// Adds recipes from an exported file: one recipe or a list. A recipe with the
// id of one already there replaces it. Nothing is imported if any is invalid.
async function importRecipes(text: string): Promise<number> {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch {
		throw new Error(getMessage('recipeInvalidJson'));
	}
	const incoming = Array.isArray(data) ? data : [data];
	incoming.forEach((recipe, index) => {
		const errors = validateRecipe(recipe);
		if (errors.length) throw new Error(`#${index + 1}: ${errors.join(' ')}`);
	});
	for (const recipe of incoming as Recipe[]) {
		if (!recipe.id) recipe.id = newId();
		const existing = recipes.findIndex(r => r.id === recipe.id);
		if (existing >= 0) recipes[existing] = recipe;
		else recipes.push(recipe);
	}
	await saveRecipes(recipes);
	renderRecipes();
	return incoming.length;
}

function newId(): string {
	return `recipe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function renderRecipes(editingId?: string): void {
	const list = document.getElementById('recipes-list');
	if (!list) return;
	list.replaceChildren(...recipes.map(recipe => renderRecipe(recipe, recipe.id === editingId)));
	initializeToggles(list);
}

function renderRecipe(recipe: Recipe, editing: boolean): HTMLElement {
	const item = document.createElement('div');
	item.className = 'setting-item recipe-item';
	item.dataset.id = recipe.id;

	const row = document.createElement('div');
	row.className = 'recipe-row';

	const info = document.createElement('div');
	info.className = 'setting-item-info';
	const name = document.createElement('div');
	name.className = 'setting-item-name';
	name.textContent = recipe.name;
	const description = document.createElement('div');
	description.className = 'setting-item-description';
	description.textContent = `{{${recipe.variable}}} · ${recipe.triggers.join(', ')}`;
	info.append(name, description);

	const controls = document.createElement('div');
	controls.className = 'setting-item-control';
	const toggle = document.createElement('div');
	toggle.className = 'checkbox-container';
	const checkbox = document.createElement('input');
	checkbox.type = 'checkbox';
	checkbox.checked = recipe.enabled !== false;
	checkbox.addEventListener('change', async () => {
		recipe.enabled = checkbox.checked;
		await saveRecipes(recipes);
	});
	toggle.appendChild(checkbox);
	const editBtn = button(getMessage('edit'), () => renderRecipes(editing ? undefined : recipe.id));
	const deleteBtn = button(getMessage('delete'), async () => {
		if (!confirm(getMessage('recipeDeleteConfirm', recipe.name))) return;
		recipes = recipes.filter(r => r.id !== recipe.id);
		await saveRecipes(recipes);
		renderRecipes();
	});
	controls.append(toggle, editBtn, deleteBtn);
	row.append(info, controls);
	item.appendChild(row);

	if (editing) item.appendChild(renderEditor(recipe));
	return item;
}

function renderEditor(recipe: Recipe): HTMLElement {
	const editor = document.createElement('div');
	editor.className = 'recipe-editor';
	const textarea = document.createElement('textarea');
	textarea.rows = 18;
	textarea.spellcheck = false;
	const { id, ...editable } = recipe;
	textarea.value = JSON.stringify(editable, null, 2);
	const errors = document.createElement('div');
	errors.className = 'recipe-errors';

	const save = button(getMessage('save'), async () => {
		let parsed: unknown;
		try {
			parsed = JSON.parse(textarea.value);
		} catch {
			errors.textContent = getMessage('recipeInvalidJson');
			return;
		}
		const problems = validateRecipe(parsed);
		if (problems.length) {
			errors.textContent = problems.join(' ');
			return;
		}
		const index = recipes.findIndex(r => r.id === id);
		const updated = { ...(parsed as Recipe), id };
		if (index >= 0) recipes[index] = updated;
		else recipes.unshift(updated);
		await saveRecipes(recipes);
		renderRecipes();
	});
	save.classList.add('mod-cta');
	const cancel = button(getMessage('cancel'), async () => {
		// Drop a new recipe that was never saved.
		recipes = await loadRecipes();
		renderRecipes();
	});

	const actions = document.createElement('div');
	actions.className = 'recipe-editor-actions';
	actions.append(save, cancel);
	editor.append(textarea, errors, actions);
	return editor;
}

function button(label: string, onClick: () => void): HTMLButtonElement {
	const b = document.createElement('button');
	b.type = 'button';
	b.textContent = label;
	b.addEventListener('click', onClick);
	return b;
}
