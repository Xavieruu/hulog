import { Shell } from '../../shell'
export default async function Page({
  params,
}: {
  params: Promise<{ route?: string[] }>
}) {
  const route = (await params).route?.join('/') ?? ''
  return (
    <Shell
      key={route}
      ctx={{ route, preview: process.env.NODE_ENV === 'development' }}
    />
  )
}
