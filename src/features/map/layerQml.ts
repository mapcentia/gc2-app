// A layer's QGIS style: the stored QML text and the switch that decides whether
// QGIS Server draws the layer with it or MapServer draws it with its classes.
import type { Layer } from '@mapcentia/gc2-sdk';

/** Whether the server has the two fields. An older server sends neither, and rejects them when sent. */
export function qmlSupported(layer: Layer | null | undefined): boolean {
  return !!layer && 'qml' in layer;
}

/** The layer as postLayer takes it: the two fields are only accepted by patchLayer. */
export function withoutQml(layer: Layer): Layer {
  const { qml: _qml, use_qml: _useQml, ...rest } = layer;
  return rest;
}

const textOf = (layer: Layer) => layer.qml?.trim() ?? '';

/**
 * What to send to patchLayer for the QGIS style, or null when nothing changed
 * or the server does not have the fields. Only what changed is sent, so a
 * flipped switch does not resend the stored QML.
 */
export function qmlPatch(saved: Layer, draft: Layer): Pick<Layer, 'qml' | 'use_qml'> | null {
  if (!qmlSupported(saved)) return null;
  const patch: Pick<Layer, 'qml' | 'use_qml'> = {};
  if (textOf(draft) !== textOf(saved)) patch.qml = textOf(draft) ? draft.qml : null;
  if (!!draft.use_qml !== !!saved.use_qml) patch.use_qml = !!draft.use_qml;
  return Object.keys(patch).length > 0 ? patch : null;
}

/** QML is chosen but there is none: the server would refuse the save. */
export function qmlMissing(draft: Layer): boolean {
  return draft.use_qml === true && !textOf(draft);
}
