# Galaxy Brain Atlas

Galaxy Atlas turns an Obsidian vault into a local map of orbiting topic groups. Notes are individual stars, and selecting a star opens its real vault links. The centre opens the vault’s hub note.

## Open the demo

1. Run `python3 tools/build.py --install-demo` from this repository. Python 3 is the only build dependency.
2. In desktop Obsidian, use **Open folder as vault** and select the `demo` folder.
3. Under **Settings → Community plugins**, allow community plugins for the demo vault and enable **Galaxy Atlas**.
4. Select the orbit icon on the left ribbon. You can also run **Galaxy Atlas: Open galaxy explorer** from the command palette.

Search by note title or select a galaxy from the sidebar. Pick a star to open the note in a tab or beside the atlas. Drag to rotate, Shift-drag to pan and scroll to zoom. **Fit** eases back to the overview. Selecting a galaxy or star glides the camera to that point. Direct drags and pinches follow your fingers. Reduced-motion settings keep camera changes immediate. The lavender threads connect every galaxy. Hover over a galaxy to highlight its threads in light blue. Linked notes in the inspector come from the vault’s Markdown links.

The bundled demo includes fictional service-desk scenarios for fleet health, change control, evidence handling and patch verification. The explorer and its artwork run locally. Obsidian updates the map from newly indexed Markdown inside the mapped folders.

## Galaxy and Brain

Use the two buttons in the atlas header to switch layouts. In **Galaxy**, stars sit in tilted orbital planes around a black hole with an accretion disk. Rotating the view changes the apparent angle of the disk and the depth of the stars. In **Brain**, the clickable notes form an irregular brain-shaped network with a branching stem. The dense lavender and cyan fibres follow real vault links. Select a dot to bring its links forward, or switch off **Connections** to show the notes on their own. Selection, search and note navigation carry across. The tab remembers its view.

Drag either view to rotate it in 3D. Hold Shift to pan, scroll to zoom, and use **Fit** to restore the opening angle. The brain layout is calculated locally from the mapped notes. Visual references include [Todd Durant’s Brain Cloud](https://todddurant.com/BrainCloud.html) and [Journey Through the Human Brain](https://www.flickr.com/photos/nihgov/48805224076/in/album-72157664030720513).

## Build

Run `python3 tools/generate_demo_seed.py` after editing the demo’s notes or hub definitions. Then run `python3 tools/build.py` to rebuild the plugin in `dist/galaxy-brain-atlas`. The project uses only Obsidian’s desktop APIs, JavaScript and canvas for the explorer.
