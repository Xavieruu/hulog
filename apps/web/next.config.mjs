export default {
  devIndicators: false,
  async headers() {
    return [
      { source: '/', headers: [{ key: 'X-Hulog-Shell', value: 'public' }] },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    ]
  },
}
