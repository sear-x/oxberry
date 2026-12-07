import { parseRecipeJson, stringifyRecipe, type OxberryRecipe, type RecipeIssue } from '../../core';
import { downloadRecipe, pickRecipeFile, readRecipeFile } from '../io/recipeFile';
import { applyRecipe } from '../state/actions';
import type { Store } from '../state/store';
import { createButton } from './controls/button';
import { h } from './dom';
import type { Toaster } from './toast';

export interface RecipeDrawer {
  el: HTMLElement;
  /** Loads a recipe file (from the picker or a drop) and applies it if valid. */
  importFile(file: File): Promise<void>;
}

/**
 * Right-hand drawer showing the live Recipe JSON. The text follows the studio
 * until you edit it; then Apply validates it and reports every problem by path.
 */
export function createRecipeDrawer(store: Store, toast: Toaster): RecipeDrawer {
  let dirty = false;

  const text = h('textarea', {
    class: 'drawer__text mono',
    spellcheck: 'false',
    autocomplete: 'off',
    autocapitalize: 'off',
    wrap: 'off',
    'aria-label': 'Recipe JSON',
  });
  const issues = h('ul', { class: 'drawer__issues', role: 'alert' });
  issues.hidden = true;

  const showIssues = (list: readonly RecipeIssue[]) => {
    issues.replaceChildren(
      ...list.map((issue) =>
        h('li', {}, [issue.path ? h('code', { text: issue.path }) : null, issue.path ? '  ' : null, issue.message]),
      ),
    );
    issues.hidden = list.length === 0;
  };

  const syncFromStore = () => {
    text.value = stringifyRecipe(store.state.recipe);
    dirty = false;
    apply.disabled = true;
    showIssues([]);
  };

  const accept = (recipe: OxberryRecipe, message: string) => {
    applyRecipe(store, recipe);
    syncFromStore();
    toast.show(message, 'ok');
  };

  const applyText = () => {
    const result = parseRecipeJson(text.value);
    if (!result.ok) {
      showIssues(result.errors);
      return;
    }
    accept(result.recipe, 'Recipe applied');
  };

  const importFile = async (file: File) => {
    try {
      const { text: content, result } = await readRecipeFile(file);
      if (!result.ok) {
        store.set({ drawerOpen: true });
        if (content) {
          text.value = content;
          dirty = true;
          apply.disabled = false;
        }
        showIssues(result.errors);
        toast.show(`${file.name} is not a valid recipe`, 'error');
        return;
      }
      accept(result.recipe, `Imported ${file.name}`);
    } catch {
      toast.show('That file could not be read.', 'error');
    }
  };

  const close = createButton({
    label: 'Close recipe drawer',
    icon: 'close',
    iconOnly: true,
    onClick: () => store.set({ drawerOpen: false }),
  });
  const apply = createButton({
    label: 'Apply',
    icon: 'check',
    variant: 'primary',
    title: 'Validate the text and apply it to the studio',
    onClick: applyText,
  });
  const copy = createButton({
    label: 'Copy',
    icon: 'copy',
    title: 'Copy the recipe text',
    onClick: async () => {
      try {
        await navigator.clipboard.writeText(text.value);
        toast.show('Recipe copied', 'ok');
      } catch {
        toast.show('Copy failed. Select the text and press Ctrl+C.', 'error');
      }
    },
  });
  const importButton = createButton({
    label: 'Import',
    icon: 'upload',
    title: 'Load a recipe .json file',
    onClick: async () => {
      const file = await pickRecipeFile();
      if (file) await importFile(file);
    },
  });
  const exportButton = createButton({
    label: 'Export',
    icon: 'download',
    title: 'Save this recipe as a .json file',
    onClick: () => {
      const fileName = downloadRecipe(store.state.recipe);
      toast.show(`Saved ${fileName}`, 'ok');
    },
  });

  text.addEventListener('input', () => {
    dirty = true;
    apply.disabled = false;
    showIssues([]);
  });
  text.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      applyText();
    }
    if (event.key === 'Tab') {
      // Keep Tab useful for indentation instead of leaving the editor.
      event.preventDefault();
      text.setRangeText('  ', text.selectionStart, text.selectionEnd, 'end');
      text.dispatchEvent(new Event('input'));
    }
  });

  const el = h('aside', { class: 'drawer', 'aria-label': 'Recipe JSON', 'data-open': 'false' }, [
    h('div', { class: 'drawer__head' }, [
      h('div', { class: 'drawer__title' }, [
        h('h2', { class: 'kicker', text: 'Recipe JSON' }),
        h('span', { class: 'drawer__sub', text: 'Settings only, never your image' }),
      ]),
      close,
    ]),
    text,
    issues,
    h('div', { class: 'drawer__foot' }, [importButton, exportButton, copy, h('span', { class: 'spacer' }), apply]),
  ]);

  store.subscribe((state, prev) => {
    if (state.drawerOpen !== prev.drawerOpen) {
      el.dataset.open = String(state.drawerOpen);
      el.inert = !state.drawerOpen;
      if (state.drawerOpen) syncFromStore();
    } else if (state.drawerOpen && !dirty && state.recipe !== prev.recipe) {
      syncFromStore();
    }
  });
  el.inert = true;
  syncFromStore();

  return { el, importFile };
}
