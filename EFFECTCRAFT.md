# COLORmesc for EffectCraft

Version **2.4.2-ec.2**, adapted from COLORmesc 2.4.2 for After Effects.

## Installation

Use **File → Scripts → Install ScriptUI Panel…** and select `COLORmesc EffectCraft.jsx`, then open it from the Window menu. Alternatively copy it to `Scripts/ScriptUI Panels/` in EffectCraft's settings folder.

## Host differences

- Palette icons are passed to ScriptUI as PNG bytes in memory. EffectCraft returns null for `Folder.temp`, which caused the After Effects version to fail on startup.
- Color editing uses a ScriptUI dialog with an editable hex value, RGB sliders and preview. It does not invoke Adobe's Edit Value command 2240, which EffectCraft does not implement as the same command.
- No temporary icon files or picker helper layers are created.
- Existing palette, ASE, scan, replacement and linking logic is retained.

## Validation and current limits

The user confirmed the ec.2 version works in EffectCraft 0.26, including the interactions fixed in that version. Automated checks also cover the panel against EffectCraft's published ScriptUI implementation (native rendering simulated), replacement, linking/unlinking, ASE parsing and cleanup. Full desktop parity across all property types, persistence and expressions has not been verified.

Reference: https://github.com/storytold/effectcraft/blob/main/docs/plugins.md

## ec.2 interaction fixes

Native icon buttons dispatch one action per click. Project changes are checked by file identity and palette composition ID instead of JavaScript wrapper identity. Palette edits run in the current ScriptUI callback; no scheduled closure is needed. The find-and-replace fields update their values on each keystroke.
