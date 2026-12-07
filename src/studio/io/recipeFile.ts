import { parseRecipeJson, recipeFileName, stringifyRecipe, type OxberryRecipe, type ParseResult } from '../../core';
import { downloadText, pickFile } from './files';

export function downloadRecipe(recipe: OxberryRecipe): string {
  const fileName = recipeFileName(recipe.name);
  downloadText(stringifyRecipe(recipe), fileName, 'application/json');
  return fileName;
}

/** Recipes are tiny. Anything bigger than this is not a recipe and is not read. */
const MAX_RECIPE_BYTES = 256 * 1024;

export async function readRecipeFile(file: File): Promise<{ text: string; result: ParseResult }> {
  if (file.size > MAX_RECIPE_BYTES) {
    return {
      text: '',
      result: { ok: false, errors: [{ path: '', message: 'That file is too large to be a recipe.' }] },
    };
  }
  const text = await file.text();
  return { text, result: parseRecipeJson(text) };
}

export function pickRecipeFile(): Promise<File | null> {
  return pickFile('application/json,.json');
}
