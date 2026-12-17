# One Microsoft Place
Leopardstown, Dublin · Exterior architectural visualisation

## Open the model

Extract the entire folder, then open **One_Microsoft_Place.blend** with Blender 4.3.2. The scene is editable without add-ons, custom Python or internet access. Keep **Assets** beside the Blender file. The clean exterior shot at frame 239 is the initial view. The viewport opens in solid shading to keep navigation responsive. Switch to Rendered view or press F12 for the full Cycles result.

Use Numpad 0 for Camera View. Type a frame number in the timeline to jump to a shot. The animated sun and the two environment maps change at the cuts. Six more still cameras in **00 | Cinematography → Architectural studies** give access to the terrace, roof, woodland face and wider context. Select a camera and use **View → Cameras → Set Active Object as Camera**. Moving across a bound marker restores the film camera.

The text blocks in the Blender Text Editor contain a shot guide and data notices. The Outliner groups the main building by elevation. For a single façade element, use Edit Mode, hover over the element and press L to select linked geometry. The plants share mesh data. For an individual variation, make the object and its data single-user first.

For performance, several distant tree and grass collections are disabled in the viewport. Their render visibility is enabled. The surrounding terrain reaches a long way outside the campus, so use **Frame Selected** on the building when navigating. The scene origin is a local metre grid. Z 0 is the entrance paving.

## Camera edit

The film runs at 24 fps for 45 seconds. All frame ranges are inclusive.

| Frames | Time in | View |
| --- | --- | --- |
| 1–180 | 0.0 s | Over the canopy |
| 181–300 | 7.5 s | South County approach |
| 301–420 | 12.5 s | The arrival court |
| 421–540 | 17.5 s | Rainscreen and glass |
| 541–660 | 22.5 s | The garden edge |
| 661–780 | 27.5 s | Roof garden |
| 781–900 | 32.5 s | Racecourse elevation |
| 901–1080 | 37.5 s | One Microsoft Place |

The **Video Sequencer** has the 48 kHz stereo score aligned at frame 1. Its output is bypassed to let Blender write clean images for finishing. The original ElevenLabs Music takes and the selected master are in `Assets/Audio`. See `Finishing/README.md` for the command-line workflow, including the image grade, editable title, shot assembly and audio. The final film is delivered separately.

## Film and stills

To re-cut the film without rendering the scene, extract the separate `One_Microsoft_Place_Edit.zip` and open its Blender edit. The camera clips, music, opening shade, text and fades are on independent strips. The edit uses Blender’s live typography, so spacing can differ slightly from the distribution master.

The stills archive includes 15 native 4K photographs and 15 HD views. For the individual camera poses, see `Finishing/photographs.json`. The end of `Finishing/README.md` explains how to create new stills. Keep `Publication_Credits.txt` with published versions.

## Sources and scope

The building, landscaping and approach were modelled from public drawings, site mapping, photographic views and film references. The 3D scene is a visual interpretation. Dimensions, tree species, roof equipment, lighting, materials and neighbouring buildings include estimates. The presentation omits people and vehicles, and the model is intended for exterior cameras. Glazing has shallow background geometry to support reflections and a sense of depth.

`References/Source_index.csv` lists the visual references and mapping sources. `References/Texture_inventory.csv` identifies each downloaded environment or texture set, its creators, licence and applicable files. The accompanying **Reference and Credits** guide expands on the reconstruction, camera edit and use of the project. For publication, retain the notices in **Publication_Credits.txt**. The project is independent of Microsoft.

The separate optional source archive contains a **Construction** folder with the builder, geographic inputs and a procedural plant generator. Extract that folder here if you plan to modify the generation scripts. Ordinary Blender edits need only this project folder.

Use `SHA256SUMS.txt` to verify the original package. The hash list covers the contents as delivered, so edited files will naturally change.
