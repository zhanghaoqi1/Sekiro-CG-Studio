# Third-party components

This editor's source is GPL-3.0-or-later. `backend/decoder/Program.cs` is adapted from SekiroAnimationBridge 0.6.0, GPL-3.0,; its license is reproduced in LICENSE. Native scene graph writing in `vendor/tag_scene.py` originated in this workspace's CG conversion scripts and has been made independent of its original directory.

Electron: MIT, https://github.com/electron/electron. Three.js: MIT, https://github.com/mrdoob/three.js. Their license files ship in npm distributions. Animation parsing uses user-configured Soulstruct/Soulstruct-Havok and SoulsFormats/SoulsAssetPipeline libraries; preserve their licenses if redistributing runtime dependencies. Game models, animations, sounds, maps and the game's Oodle DLL are read from the user's own game installation and are not application source.

Engineering references: https://www.electronjs.org/docs/latest/tutorial/security and https://threejs.org/docs/.
