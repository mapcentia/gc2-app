# QML in the style editor, with a switch to MapServer — Design

Date: 2026-11-27
Status: Approved by the user (app side). The backend fields were specified and approved
separately in the geocloud2 repo.

## Goal

In the old admin GUI a layer can be styled by pasting a QGIS .qml; QGIS Server then
draws the layer. The new app could neither show nor change that. Bring it to Map > Style,
and make it easy to change between QML and MapServer drawing without deleting the QML.

## Decided with the user

- A switch at the top of the style drawer: "Drawn with: MapServer | QML".
- **QML chosen:** a large text box for the QML; the classes are hidden, as they are not
  used. Saving with QML chosen and an empty box is not possible.
- **MapServer chosen:** the classes as before. The QML stays stored and is back when
  switching to QML again.
- Save stores the choice and the text together with the rest. A QML the server refuses
  shows the server's message.
- Older servers without the fields show neither switch nor box.
- Sub-users see the choice, locked; only the database owner may change it.

## Approaches

- **Switch plus stored text** — chosen by the user: no need to delete and re-paste.
- **Text box only, empty means MapServer** (the old GUI) — rejected by the user.

## Contract (backend, SDK 0.3.9)

Top level of the v4 layer resource: `qml: string | null`, `use_qml: boolean`. Read with
getLayer; written with patchLayer only (postLayer does not take them), owner only.
`use_qml` absent leaves the drawing as it is. Errors the app shows as received:
INVALID_QML, QML_MISSING, QML_UNSUPPORTED_GEOMETRY, EXTERNAL_SOURCE (409).

## Builder's calls

- Save is two requests: postLayer with properties and classes as before, then patchLayer
  with only the QML fields that changed. A flipped switch does not resend the QML.
- The fields are sent only when getLayer returned the `qml` key.
- A layer drawn from an external WMS cannot be told apart beforehand; the switch is
  shown and the server's 409 message appears on save.
- Cached tiles are not cleared by the switch (as for other style changes); the help
  text under the switch says so.
- The QML box is a plain monospace text area (the code editor has no XML mode).
- Pure logic in `src/features/map/layerQml.ts` with unit tests.

## Verification

- `npm test`, `npm run typecheck`, `npm run build`.
- In the browser on a layer with a QML: the drawer opens on QML with the text; switching
  to MapServer and saving makes WMS and legend show the classes; switching back and
  saving restores the QGIS drawing, with the QML unchanged on the server.
