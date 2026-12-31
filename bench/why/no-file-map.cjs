/**
 * Loaded into npm with NODE_OPTIONS. On Windows npm's tar opens each small file with UV_FS_O_FILEMAP, which writes it
 * through a memory map. This takes that flag off, so the files are written in the ordinary way.
 */
const fs = require('node:fs');

const FILE_MAP = fs.constants.UV_FS_O_FILEMAP;
const open = fs.open;

/**
 * Opens a file without a memory map.
 * @param {import('node:fs').PathLike} file - Path.
 * @param {...unknown} rest - Flags, mode and callback.
 */
fs.open = function openWithoutMap(file, ...rest) {
    if (typeof rest[0] === 'number') {
        rest[0] &= ~FILE_MAP;
    }
    Reflect.apply(open, this, [file, ...rest]);
};
