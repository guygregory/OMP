# One Microsoft Place

An independent architectural visualisation of Microsoft Ireland’s campus in Leopardstown, Dublin.

## Open the Blender project

The [editable project](OneMicrosoftPlace/) includes the scene, materials, vegetation, lighting, cameras, audio and finishing scripts. For a standalone copy, [download the Blender ZIP](https://github.com/guygregory/OMP/releases/download/v1.0.0/One_Microsoft_Place_Blender.zip) and extract the entire folder.

To work from Git, install [Git LFS](https://git-lfs.com/) for the scene and two 8K environment maps, then run

```sh
git lfs install
git clone https://github.com/guygregory/OMP.git
cd OMP
git lfs pull
```

For an existing checkout, run `git pull --ff-only` and `git lfs pull` in the repository after installing Git LFS.

Open `OneMicrosoftPlace/One_Microsoft_Place.blend` in Blender 4.3.2. Keep the `Assets` folder beside the scene. The [project guide](OneMicrosoftPlace/README.md) lists the eight camera shots and [finishing instructions](OneMicrosoftPlace/Finishing/README.md) cover rendering and assembly.

## Film downloads

[Compare four alternate scores](https://github.com/guygregory/OMP/releases/tag/v1.1.0) or [download the original film and production files](https://github.com/guygregory/OMP/releases/tag/v1.0.0).

| File | Contents |
| --- | --- |
| One_Microsoft_Place.mp4 | 45-second 1080p film with music, H.264 and AAC |
| One_Microsoft_Place_Master.mov | 1080p ProRes master with 24-bit PCM audio |
| One_Microsoft_Place_Guide.pdf | 13-page model and film guide with references and credits |
| One_Microsoft_Place_Stills.zip | 15 PNGs, 31 JPEGs and supporting documentation |
| One_Microsoft_Place_Blender.zip | Editable Blender project with assets, cameras and lighting |

To verify the five original release downloads, save [SHA256SUMS](SHA256SUMS) alongside them and run `sha256sum -c SHA256SUMS` in that folder. To verify the project checkout, run `sha256sum -c SHA256SUMS.txt` inside `OneMicrosoftPlace`.
