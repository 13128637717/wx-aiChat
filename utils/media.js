function fileToDataUri(filePath) {
  return compress(filePath).then(function (path) {
    return readBase64(path)
  })
}

function compress(filePath) {
  return new Promise(function (resolve) {
    wx.compressImage({
      src: filePath,
      quality: 72,
      success: function (res) {
        resolve(res.tempFilePath || filePath)
      },
      fail: function () {
        resolve(filePath)
      }
    })
  })
}

function readBase64(filePath) {
  return new Promise(function (resolve, reject) {
    wx.getFileSystemManager().readFile({
      filePath: filePath,
      encoding: 'base64',
      success: function (res) {
        resolve('data:image/jpeg;base64,' + res.data)
      },
      fail: reject
    })
  })
}

function persistLocal(tempPath, prefix) {
  return new Promise(function (resolve) {
    const fs = wx.getFileSystemManager()
    const dest =
      wx.env.USER_DATA_PATH +
      '/' +
      (prefix || 'img') +
      '-' +
      Date.now() +
      '-' +
      Math.random().toString(36).slice(2, 7) +
      '.jpg'
    fs.saveFile({
      tempFilePath: tempPath,
      filePath: dest,
      success: function () {
        resolve(dest)
      },
      fail: function () {
        resolve(tempPath)
      }
    })
  })
}

function chooseImages(count) {
  return new Promise(function (resolve, reject) {
    wx.chooseMedia({
      count: count || 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: function (res) {
        const files = (res.tempFiles || []).map(function (f) {
          return f.tempFilePath
        })
        resolve(files)
      },
      fail: function (err) {
        if (err && /cancel/i.test(err.errMsg || '')) resolve([])
        else reject(err)
      }
    })
  })
}

function saveRemoteToAlbum(url, kind) {
  return new Promise(function (resolve, reject) {
    if (!url) {
      reject(new Error('没有可保存的文件'))
      return
    }
    if (url.indexOf('data:') === 0) {
      reject(new Error('当前结果无法直接保存'))
      return
    }
    wx.downloadFile({
      url: url,
      success: function (res) {
        if (res.statusCode !== 200) {
          reject(new Error('下载失败'))
          return
        }
        const path = res.tempFilePath
        const save =
          kind === 'video'
            ? function (cb) {
                wx.saveVideoToPhotosAlbum({ filePath: path, success: cb.success, fail: cb.fail })
              }
            : function (cb) {
                wx.saveImageToPhotosAlbum({ filePath: path, success: cb.success, fail: cb.fail })
              }
        save({
          success: function () {
            resolve()
          },
          fail: function (err) {
            if (err && /auth deny|authorize/i.test(err.errMsg || '')) {
              wx.showModal({
                title: '需要相册权限',
                content: '请在设置中允许保存到相册',
                success: function (r) {
                  if (r.confirm) wx.openSetting()
                }
              })
            }
            reject(err)
          }
        })
      },
      fail: reject
    })
  })
}

module.exports = {
  fileToDataUri,
  persistLocal,
  chooseImages,
  saveRemoteToAlbum
}
