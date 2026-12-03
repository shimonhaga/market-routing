/** 秒を「N分」「H時間M分」に (分単位で四捨五入) */
export const formatDuration = (seconds: number): string => {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}分`
  return `${Math.floor(minutes / 60)}時間${minutes % 60}分`
}

/** 開始時刻 + 経過秒 を HH:MM に */
export const formatClock = (start: Date, seconds: number): string => {
  const t = new Date(start.getTime() + seconds * 1000)
  return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
}

/** 距離を 10 m 単位の概数で */
export const formatMeters = (meters: number): string => `約${Math.round(meters / 10) * 10}m`
