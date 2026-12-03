import { describe, test, expect } from 'vitest';
import { withNewDefaults } from './recipe-storage';
import { DEFAULT_RECIPES, Recipe } from './recipes';

const ids = (recipes: Recipe[]) => recipes.map(r => r.id);
const mine: Recipe = { id: 'mine', name: 'Mine', triggers: ['https://a.example/'], variable: 'x' };

describe('withNewDefaults', () => {
	test('a list saved before tracking gets the starter recipes it lacks', () => {
		const youtube = DEFAULT_RECIPES.find(r => r.id === 'youtube-ask')!;
		expect(ids(withNewDefaults([youtube, mine], null))).toEqual(['youtube-ask', 'mine', 'google-ai-mode']);
	});

	test('a starter recipe the user deleted is not added back', () => {
		expect(ids(withNewDefaults([mine], ['youtube-ask', 'google-ai-mode']))).toEqual(['mine']);
	});

	test('a starter recipe shipped after the last save is added', () => {
		expect(ids(withNewDefaults([mine], ['youtube-ask']))).toEqual(['mine', 'google-ai-mode']);
	});
});
