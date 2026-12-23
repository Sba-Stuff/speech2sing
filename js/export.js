var btnExport = document.getElementById('btnExport');
var lblStatus = document.getElementById('status');

function getExtension(mime) {
  var types = {webm: "webm", ogg: "ogg", wav: "wav", "x-wav": "wav",
               mp4: "m4a", mpeg: "mp3", aac: "aac"};
  var match = /\/([\w-]+)/.exec(mime || "");
  return (match && types[match[1]]) || "bin";
}

// turn a sound name into a file name which is not yet in used
function getFileName(name, ext, used) {
  var base = name.replace(/[\\\/:*?"<>|\x00-\x1f]/g, "_");
  var fileName = base + "." + ext;
  for (var i = 2; used[fileName.toLowerCase()]; i++) {
    fileName = base + " (" + i + ")." + ext;
  }
  used[fileName.toLowerCase()] = true;
  return fileName;
}

function getZipName() {
  var d = new Date();
  function pad(n) { return ("0" + n).slice(-2); }
  return 'speech2sing ' + d.getFullYear() + '-' + pad(d.getMonth() + 1) +
    '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + '-' +
    pad(d.getMinutes()) + '-' + pad(d.getSeconds()) + '.zip';
}

function downloadBlob(blob, fileName) {
  var url = window.URL.createObjectURL(blob);
  var link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // revoking immediately may cancel the download
  setTimeout(function () { window.URL.revokeObjectURL(url); }, 60000);
}

function describeCount(n) {
  return n + (n === 1 ? " recording" : " recordings");
}

function exportAllSounds() {
  btnExport.disabled = true;
  lblStatus.textContent = "Preparing ZIP...";
  var used = {};
  var entries = [];
  getSoundNames().then(function (names) {
    return names.reduce(function (chain, item) {
      // the in-memory fallback gives plain strings
      var name = typeof item === "string" ? item : item.name;
      return chain.then(function () {
        return getSound(name);
      }).then(function (sound) {
        var fileName = getFileName(name, getExtension(sound.file.type), used);
        entries.push({name: fileName, blob: sound.file, date: item.date});
      });
    }, Promise.resolve());
  }).then(function () {
    return makeZip(entries);
  }).then(function (zip) {
    downloadBlob(zip, getZipName());
    lblStatus.textContent = "Exported " + describeCount(entries.length) + ".";
  })['catch'](function (e) {
    lblStatus.textContent = "Unable to export: " + ((e.target && e.target.error) || e);
  }).then(function () {
    btnExport.disabled = false;
  });
}

// called by storage.js once the database is ready
function startup() {
  getSoundNames().then(function (names) {
    lblStatus.textContent = names.length ?
      describeCount(names.length) + " saved in this browser" :
      "There is no recording to export.";
    btnExport.disabled = !names.length;
    btnExport.onclick = exportAllSounds;
  })['catch'](function (e) {
    lblStatus.textContent = "Unable to read recordings: " + e;
  });
}
