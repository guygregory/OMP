# Camera plates and film finishing

The delivered movie is ready for playback. These steps reproduce the edit from the model or let you change one shot. Work from the folder that contains `One_Microsoft_Place.blend`. The commands assume that Blender 4.3.2 and FFmpeg are available on your path. On other systems, use the path to each application. Allow about 16 GB of free storage for a complete run.

## Render the cameras

For a standard clean render, open the project and use **Render → Render Animation**. The camera markers run from frame 1 to frame 1080. The preset writes AgX RGB 16-bit PNGs at 1920 × 1080, with a common cap of 16 samples. The soundtrack sits in the Video Sequencer for timing. The sequencer is bypassed in Output to preserve the camera images.

The optional background script reproduces the sample limits used for the release and resumes at the first missing frame. It keeps the CPU in use for many hours on a small machine. This command renders the whole edit.

    blender --background One_Microsoft_Place.blend --python-exit-code 1 --python Finishing/render.py

For just the fourth shot, use the following command.

    blender --background One_Microsoft_Place.blend --python-exit-code 1 --python Finishing/render.py -- --start 421 --end 540

Append `-- --check` to the first command to inspect the schedule without rendering. Options after the delimiter include `--folder Renders_v2` and `--samples 64`. If you change a shot, select a new folder or move aside its earlier frames. The script skips complete files. Each entry in `sampling.json` is keyed by the first frame that uses those settings. They stay in effect until the next entry. The first three values specify the sample cap, minimum samples and adaptive threshold. An optional fourth value gives the image scale as a percentage of the final resolution.

For the sign close-up, the 150% setting renders at 2880 × 1620 and uses the accurate denoising prefilter. The finishing script resolves the resulting images to HD with a two-lobe Lanczos filter before the temporal pass. Add `--native` after the Blender argument delimiter to render all cameras directly at HD. Choose a new folder when switching modes.

## Finish locally

Use a regular Python 3.12 environment for this stage. The Blender Python installation can stay unchanged. FFmpeg 7.1 with libx264, zscale, prores_ks and prores_metadata, plus ffprobe, was used for the film. Run the following inside your preferred Python virtual environment.

    python -m pip install -r Finishing/requirements.txt
    python Finishing/finish.py

The script reads `Renders/OMP_0001.png` through `Renders/OMP_1080.png`. It also accepts the prefixes `f` and an empty prefix. In each shot, a motion-compensated filter uses adjacent exposures to reduce flicker. It excludes colours and edges that diverge, and stops at every cut. Every output frame has its own camera render. A display-referred grade, gentle highlight diffusion and lens falloff precede the title. The opening title uses the bundled Lato files. The soundtrack and publication notices are added at assembly.

The intermediate files in `Intermediates` are individual 10-bit ProRes 422 HQ shots without audio. The default output folder `Film` contains the full ProRes HQ master with 24-bit stereo PCM and the H.264 viewing copy with 320 kb/s AAC stereo. Both are 24 fps, Rec.709 and 45 seconds. Finishing replaces previous outputs with the same names. Use `--output` and `--work` for new versions.

## Changes and stills

Rebuild one shot and assemble again, reusing the other seven completed files.

    python Finishing/finish.py --shot 4
    python Finishing/finish.py --assemble --output Film_v2

Use `--frames Renders_v2` to read a different image folder. Use `--no-title`, `--no-fades` or `--no-temporal` while making the affected shots to omit an effect. Edit `TITLE`, `LOCATION` and `TYPES` near the top of `finish.py` to revise the typography. The two title lines are drawn at four times the target resolution and reduced before compositing. A change to the wording requires another pass on shot 1.

This command writes a clean graded still of the approach. It reads the adjacent frames for the temporal filter. Add `--no-temporal` to use just the chosen frame.

    python Finishing/finish.py --still 235 --output Stills

If you replace the music, retain the reference file name, 48 kHz stereo format, exact 45-second duration and starting point. Revise the music credit in the assembly function as appropriate. For distribution, keep `Publication_Credits.txt` with the film. A platform that discards metadata should carry those notices in the visible description or accompanying credit page.

## Native 4K photographs

The 15 additional UHD pictures are individual 3840 × 2160 still renders. The numbered studies use poses from the camera moves with the shutter fixed for a sharp exposure. The lettered studies use the six separate architectural cameras. The film stays at 1920 × 1080. The photographs have no titles or fades.

From the project folder render, then grade one or more images by identifier.

    blender --background One_Microsoft_Place.blend --python-exit-code 1 --python Finishing/photographs.py -- --only 02 04 C
    python Finishing/photographs.py --only 02 04 C

To build the whole set, remove `-- --only 02 04 C` from the Blender command and `--only 02 04 C` from the Python command. The first step writes to `Photo_plates` and skips existing plates. The second step writes fresh quality-98 sRGB JPEGs and 16-bit RGB PNGs to `Photographs`. Use `--plates` in both commands to specify a different plate folder. Use `--dest` in the second command to change the final output folder.

The second column of each row in `photographs.json` sets the lighting frame and, for numbered views, the camera pose. To make another view, adjust the frame or the camera in a copy of the project and select a fresh plate folder.

