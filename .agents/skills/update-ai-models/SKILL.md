---
name: update-ai-models
description: >-
  Add, replace, deprecate, or refresh OpenRouter AI model definitions and
  pricing in tj-books. Use when the user asks to add a new model, swap/replace
  an existing model (e.g., flash/pro aliases), update default models, or
  refresh OpenRouter model pricing.
---

# Update AI Models (`tj-books`)

Follow this checklist whenever adding, replacing, or refreshing AI text models
in `tj-books`. (Note: companion backend redirects live in `tj-gen/src/lib/aiProviders.ts`.)

## 1. Verify Live Model Metadata & Pricing on OpenRouter
Query the public OpenRouter models API to confirm exact model IDs, display
names, and per-1M token pricing (`pricing.prompt * 1e6`,
`pricing.completion * 1e6`):

```bash
curl -s https://openrouter.ai/api/v1/models | python3 -c "
import sys, json
models = json.load(sys.stdin)['data']
query = '<model-substring>'.lower()
for m in models:
    if query in m['id'].lower():
        p = m.get('pricing', {})
        inp = float(p.get('prompt', 0)) * 1e6
        out = float(p.get('completion', 0)) * 1e6
        print(f\"{m['id']} | {m['name']} | in=\${inp:g}/1M out=\${out:g}/1M\")
"
```

## 2. Audit Existing References
Before editing, grep `src/` for the old model ID(s) so no hardcoded fallbacks
or options are missed:

```bash
grep -rn -E "<old-model-id>" src
```

## 3. Update `tj-books` Files
1. **`src/constants/models.ts`**
   - Update `FRONTIER_LATEST_MODELS` (and `AI_MODELS` / `FREE_MODEL_IDS` if the
     model is a standard or free-tier model) with the exact `id`, `name`,
     `category` (`'flash'` or `'pro'`), `inputCost1M`, and `outputCost1M`.
   - Update `MODEL_PRICES_LAST_UPDATED` if performing a full pricing refresh.
2. **`src/store/uiStore.ts`**
   - In `initializeClientState`, add `localStorage` migration branches mapping
     replaced/deprecated model IDs (both with and without leading `~` if
     applicable) to the new ID for:
     - `custom_default_story_model`
     - `custom_default_glossary_model`
     - `custom_default_translation_model`
   - Only change the default initial values (`defaultStoryModel`, etc.) if the
     user explicitly requested changing defaults.
3. **`src/components/reader/ConsistencyCheckModal.tsx`**
   - Check the hardcoded fallback `<option>` list and `story.model !== ...`
     guards; replace any deprecated model IDs.
4. **`src/components/creator/ModelSelectionModal.tsx`**
   - Add or update entries in `MODEL_DETAILS` (`verdict`, `languages`) for new
     or replacement models.
5. **`src/utils/modelUtils.ts`**
   - Confirm `getModelBaseName` and `getModelThinkingSupport` classify the new
     model ID appropriately (only edit if introducing a new provider or
     non-standard reasoning mode).

## 4. Verify
Run the TypeScript typecheck (do **not** run `npm run deploy`):

```bash
npx tsc --noEmit
```
