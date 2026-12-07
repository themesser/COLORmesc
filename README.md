# COLORmesc

A compact color palette and find-and-replace panel for **Adobe After Effects**, by Thomas Euvrie.

Import your colors, apply them to your artwork, and keep a project palette available across compositions.

<img src="colormesc.jpg" alt="COLORmesc panel with swatches, palette tools and find-and-replace fields" width="202">

**Current version: 2.4.2** · [Download COLORmesc.jsx](https://tomaever.com/freebies/COLORmesc.jsx?v=2.4.2) · [Portfolio](https://tomaever.com/freebies)

## Features

- Add and edit color swatches with the After Effects color picker.
- Import Adobe Swatch Exchange (`.ase`) files into the panel palette.
- Apply a swatch to selected color properties, with a fallback to available layer colors.
- Read unique colors from the active composition: shape fills and strokes, effects, solids and text fills and strokes.
- Link composition colors to project palette controllers using expressions, or unlink them while keeping their current colors.
- Find a hex color and replace it in the active composition, including colors linked by COLORmesc.
- Store the palette inside the After Effects project so it can be reloaded across compositions.
- Wrap palette swatches and tools to fit a narrow panel.

## Installation

1. Download `COLORmesc.jsx`.
2. Copy it into the **Scripts/ScriptUI Panels** folder of your After Effects installation.
3. Restart After Effects, then choose **Window → COLORmesc.jsx**.
4. Dock the panel wherever you prefer.

For example, on macOS with After Effects 2026:

```text
/Applications/Adobe After Effects 2026/Scripts/ScriptUI Panels/
```

The script uses ExtendScript and ScriptUI. It has been developed with After Effects 2026 on macOS; other versions and platforms have not been verified.

## Using the palette

| Action | Result |
| --- | --- |
| Click a color | Apply it to the timeline selection |
| Shift-click a color | Edit it with the After Effects color picker |
| Shift-Option-click (Mac) / Shift-Alt-click (Windows) | Delete the swatch |
| Click **+** | Add a color |
| Shift-click **+**, or click the folder icon | Import an ASE palette; append its colors |
| Click the refresh icon | Reload the palette stored in the project |
| Shift-click the refresh icon | Clean unused stored colors while retaining referenced colors |
| Click **Read comp colors** | Add unique colors from the active composition |
| Click the chain icon | Link composition colors to palette controllers |
| Shift-click the chain icon | Remove COLORmesc links and retain current colors |

Use the two hex fields in **Find and replace**, then click **Replace colors**. Color matching uses rounded 8-bit RGB values and preserves alpha. Existing expressions from other tools are protected.

Save the `.aep` to retain palette changes. COLORmesc stores its palette in a dedicated project composition; do not delete that composition while linked colors still use it. Deleting a swatch can retain its underlying controller when an expression still references it. Shift-refresh cleans up unused stored entries.

## Source

The complete script is in [`COLORmesc.jsx`](COLORmesc.jsx). No build step is required.

This repository publishes version 2.4.2, previously named Replace Colors. Later versions of the interface removed the displayed version label; the version remains in the source.
