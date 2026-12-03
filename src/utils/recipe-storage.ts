import browser from './browser-polyfill';
import { DEFAULT_RECIPES, Recipe } from './recipes';

// Recipes live in local storage: sync storage caps each item at 8 KB.
const STORAGE_KEY = 'recipes';

// The saved recipes. The first time, before any are saved, the starter recipes.
export async function loadRecipes(): Promise<Recipe[]> {
	const data = await browser.storage.local.get(STORAGE_KEY);
	const saved = data[STORAGE_KEY];
	return Array.isArray(saved) ? (saved as Recipe[]) : DEFAULT_RECIPES.map(r => ({ ...r }));
}

export async function saveRecipes(recipes: Recipe[]): Promise<void> {
	await browser.storage.local.set({ [STORAGE_KEY]: recipes });
}
