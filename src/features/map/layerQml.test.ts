import { expect, test } from 'vitest';
import type { Layer } from '@mapcentia/gc2-sdk';
import { qmlMissing, qmlPatch, qmlSupported, withoutQml } from './layerQml';

const QML = '<qgis version="3.34"></qgis>';
const layer = (over: Partial<Layer> = {}): Layer => ({ name: 'dagi.kommune.the_geom', properties: {}, classes: [], ...over });

test('qmlSupported: only when the server sent the qml key', () => {
  expect(qmlSupported(layer({ qml: null, use_qml: false }))).toBe(true);
  expect(qmlSupported(layer({ qml: QML, use_qml: true }))).toBe(true);
  // An older server sends neither key, and rejects them when sent.
  expect(qmlSupported(layer())).toBe(false);
  expect(qmlSupported(null)).toBe(false);
});

test('withoutQml leaves the two fields out and keeps the rest', () => {
  const l = layer({ qml: QML, use_qml: true, properties: { opacity: '50' } });
  expect(withoutQml(l)).toEqual({ name: 'dagi.kommune.the_geom', properties: { opacity: '50' }, classes: [] });
  expect(l.qml).toBe(QML);
});

test('qmlPatch: nothing when nothing changed', () => {
  expect(qmlPatch(layer({ qml: QML, use_qml: true }), layer({ qml: QML, use_qml: true }))).toBeNull();
  expect(qmlPatch(layer({ qml: null, use_qml: false }), layer({ qml: '', use_qml: false }))).toBeNull();
});

test('qmlPatch: nothing on a server without the fields, whatever the draft holds', () => {
  expect(qmlPatch(layer(), layer({ qml: QML, use_qml: true }))).toBeNull();
});

test('qmlPatch: only the switch when only the switch changed, so the stored QML is not resent', () => {
  expect(qmlPatch(layer({ qml: QML, use_qml: true }), layer({ qml: QML, use_qml: false }))).toEqual({ use_qml: false });
  expect(qmlPatch(layer({ qml: QML, use_qml: false }), layer({ qml: QML, use_qml: true }))).toEqual({ use_qml: true });
});

test('qmlPatch: only the text when only the text changed', () => {
  expect(qmlPatch(layer({ qml: QML, use_qml: true }), layer({ qml: '<qgis/>', use_qml: true }))).toEqual({ qml: '<qgis/>' });
});

test('qmlPatch: a new QML switched on sends both', () => {
  expect(qmlPatch(layer({ qml: null, use_qml: false }), layer({ qml: QML, use_qml: true }))).toEqual({ qml: QML, use_qml: true });
});

test('qmlPatch: an emptied QML is sent as null', () => {
  expect(qmlPatch(layer({ qml: QML, use_qml: false }), layer({ qml: '  ', use_qml: false }))).toEqual({ qml: null });
});

test.each<[Partial<Layer>, boolean]>([
  [{ qml: '', use_qml: true }, true],
  [{ qml: '   ', use_qml: true }, true],
  [{ qml: null, use_qml: true }, true],
  [{ qml: QML, use_qml: true }, false],
  [{ qml: '', use_qml: false }, false],
  [{}, false],
])('qmlMissing(%j) is %s', (over, want) => {
  expect(qmlMissing(layer(over))).toBe(want);
});
