import { canonicalDraftJson } from "./handoff.js";

// Keep large immutable strings out of the per-step JSON. Compare them in
// order and in full, even if the image ID, dimensions and byte count match.
function metadata(draft) {
  const compact = {
    ...draft, updatedAt: null,
    screenshots: draft.screenshots.map(image => ({ ...image, dataUrl: "" }))
  };
  if (draft.branding !== undefined) compact.branding = { ...draft.branding, logoDataUrl: null };
  return canonicalDraftJson(compact);
}

export function captureOfficeDraft(draft) {
  const initial = metadata(draft);
  const logo = draft.branding?.logoDataUrl;
  const images = draft.screenshots.map(({ id, dataUrl, annotations, masks }) => ({
    id, dataUrl, ...structuredClone({ annotations, masks })
  }));
  const byId = new Map();
  for (const image of images) if (!byId.has(image.id)) byId.set(image.id, image);
  return {
    title: draft.title ?? "",
    description: draft.description ?? "",
    steps: draft.steps.map(({ id, instruction, screenshotId }) => ({
      id, instruction, screenshotId, image: byId.get(screenshotId)
    })),
    matches(current) {
      return current.branding?.logoDataUrl === logo &&
        current.screenshots.length === images.length &&
        current.screenshots.every((image, index) => image.dataUrl === images[index].dataUrl) &&
        metadata(current) === initial;
    }
  };
}
