import { NextResponse } from 'next/server';
import { getAudioDevicesApiUrl } from '@/src/utils/ApiUrls';

// Server-side switch: deletion is disabled unless ALLOW_DEVICE_DELETE=true is set explicitly.
function isDeviceDeleteAllowed(): boolean {
  return process.env.ALLOW_DEVICE_DELETE === 'true';
}

async function forwardDeviceRequest(method: 'GET' | 'DELETE', deviceKey: string) {
  try {
    const upstreamUrl = `${getAudioDevicesApiUrl()}/${deviceKey}`;
    console.info(`Starting ${method} ${upstreamUrl}`);
    const res = await fetch(upstreamUrl, {
      method,
      cache: 'no-store',
    });

    const contentType = res.headers.get('content-type') ?? '';

    if (contentType.includes('application/json')) {
      const data = await res.json();
      return NextResponse.json(data, { status: res.status });
    }

    const text = await res.text();
    return new NextResponse(text || null, {
      status: res.status,
      headers: contentType ? { 'content-type': contentType } : undefined,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Upstream device request failed';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ deviceKey: string }> }
) {
  const { deviceKey } = await params;
  return forwardDeviceRequest('GET', deviceKey);
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ deviceKey: string }> }
) {
  if (!isDeviceDeleteAllowed()) {
    return NextResponse.json(
      { error: 'Device deletion is disabled in this deployment.', code: 'DELETE_DISABLED' },
      { status: 403 }
    );
  }

  const { deviceKey } = await params;
  return forwardDeviceRequest('DELETE', deviceKey);
}

