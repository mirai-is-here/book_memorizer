export function isAudioFile(file: File): boolean {
  return file.size > 0 && (file.type.startsWith('audio/') || /\.(aac|flac|m4a|mp3|oga|ogg|opus|wav|webm)$/i.test(file.name))
}

export function recordedAudioFile(chunks: Blob[], mimeType: string, number: string): File {
  const type = mimeType || chunks[0]?.type || ''
  const format = type.split(';', 1)[0].split('/')[1]
  const extension = format === 'mp4' ? 'm4a' : (format || 'audio')
  return new File(chunks, `セリフ${number}-録音.${extension}`, { type })
}
