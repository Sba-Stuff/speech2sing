// Minimal ZIP writer. Files are stored without compression, as audio barely
// compresses anyway. No ZIP64, so the archive is limited to 4 GB.
var crcTable = null;

function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c;
    }
  }
  var crc = -1;
  for (var i = 0; i < bytes.length; i++) {
    crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ -1) >>> 0;
}

function readBlobBytes(blob) {
  return new Promise(function (resolve, reject) {
    var fr = new FileReader();
    fr.onload = function () { resolve(new Uint8Array(fr.result)); };
    fr.onerror = function () { reject(fr.error); };
    fr.readAsArrayBuffer(blob);
  });
}

// fields is a list of [value, size in bytes], written in little endian
function zipRecord(fields) {
  var size = fields.reduce(function (sum, f) { return sum + f[1]; }, 0);
  var view = new DataView(new ArrayBuffer(size));
  var pos = 0;
  fields.forEach(function (f) {
    if (f[1] === 2) view.setUint16(pos, f[0], true);
    else view.setUint32(pos, f[0], true);
    pos += f[1];
  });
  return view.buffer;
}

function dosDateTime(date) {
  if (!date || date.getFullYear() < 1980) date = new Date(1980, 0, 1);
  return {
    time: date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1,
    date: (date.getFullYear() - 1980) << 9 | (date.getMonth() + 1) << 5 | date.getDate()
  };
}

// entries: [{name: String, blob: Blob, date: Date (optional)}]
// returns a Promise of the zip file as a Blob
function makeZip(entries) {
  var parts = [];
  var directory = [];
  var offset = 0;
  var dirSize = 0;

  function addEntry(entry) {
    // read one file at a time to keep memory usage low
    return readBlobBytes(entry.blob).then(function (bytes) {
      var name = new TextEncoder().encode(entry.name);
      var dt = dosDateTime(entry.date);
      // fields shared by the local header and the central directory
      var common = [
        [20, 2], [0x0800, 2], [0, 2], // version, UTF-8 names, stored
        [dt.time, 2], [dt.date, 2],
        [crc32(bytes), 4], [bytes.length, 4], [bytes.length, 4],
        [name.length, 2], [0, 2] // name length, extra length
      ];
      var header = zipRecord([[0x04034b50, 4]].concat(common));
      parts.push(header, name, entry.blob);

      var record = zipRecord([[0x02014b50, 4], [20, 2]].concat(common, [
        [0, 2], [0, 2], [0, 2], [0, 4], // comment, disk, attributes
        [offset, 4]
      ]));
      directory.push(record, name);
      dirSize += record.byteLength + name.length;
      offset += header.byteLength + name.length + bytes.length;
    });
  }

  return entries.reduce(function (chain, entry) {
    return chain.then(function () { return addEntry(entry); });
  }, Promise.resolve()).then(function () {
    if (entries.length > 0xffff || offset + dirSize > 0xffffffff) {
      throw new Error("Too much data for a single zip file");
    }
    var end = zipRecord([
      [0x06054b50, 4], [0, 2], [0, 2],
      [entries.length, 2], [entries.length, 2],
      [dirSize, 4], [offset, 4], [0, 2]
    ]);
    return new Blob(parts.concat(directory, [end]), {type: "application/zip"});
  });
}
