// The copy of a large company takes several gigabytes. A PC without room for it
// stays online-only instead of filling its disk.
const fs = require('fs');
const path = require('path');
const { userFile } = require('./userFiles');

const NEEDED_BYTES = 10 * 1024 ** 3;

/** True when the copy exists already or there is room for a new one; also when that cannot be told. */
function hasRoomForCopy(statfs = fs.statfsSync) {
  const databaseDir = userFile('pc-database');
  if (fs.existsSync(path.join(databaseDir, 'PG_VERSION'))) return true;
  try {
    const disk = statfs(path.dirname(databaseDir));
    return disk.bavail * disk.bsize >= NEEDED_BYTES;
  } catch {
    return true;
  }
}

module.exports = { hasRoomForCopy };
