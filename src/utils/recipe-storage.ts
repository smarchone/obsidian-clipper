import browser from './browser-polyfill';
import { DEFAULT_RECIPES, Recipe } from './recipes';

// Recipes live in local storage: sync storage caps each item at 8 KB.
const STORAGE_KEY = 'recipes';
// Starter recipes already offered to the user, so a new one shipped later is
// added once, and one the user deleted is not added back.
const OFFERED_KEY = 'recipeDefaultsOffered';

export async function loadRecipes(): Promise<Recipe[]> {
	const data = await browser.storage.local.get([STORAGE_KEY, OFFERED_KEY]);
	const saved = data[STORAGE_KEY];
	if (!Array.isArray(saved)) return DEFAULT_RECIPES.map(r => ({ ...r }));
	return withNewDefaults(saved as Recipe[], (data[OFFERED_KEY] as string[] | undefined) || null);
}

// Adds starter recipes not offered before. Saved lists from before this was
// tracked count as having been offered the recipes they contain.
export function withNewDefaults(saved: Recipe[], offered: string[] | null): Recipe[] {
	const seen = new Set(offered ?? saved.map(r => r.id));
	const added = DEFAULT_RECIPES.filter(r => !seen.has(r.id) && !saved.some(s => s.id === r.id));
	return [...saved, ...added.map(r => ({ ...r }))];
}

export async function saveRecipes(recipes: Recipe[]): Promise<void> {
	const data = await browser.storage.local.get(OFFERED_KEY);
	const offered = new Set<string>((data[OFFERED_KEY] as string[] | undefined) || []);
	DEFAULT_RECIPES.forEach(r => offered.add(r.id));
	await browser.storage.local.set({ [STORAGE_KEY]: recipes, [OFFERED_KEY]: [...offered] });
}
