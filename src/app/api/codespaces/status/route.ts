import { NextResponse } from 'next/server';
import { getCodespace } from '@/src/server/codespaceCtrl';
import { codespaceCtrlError } from '@/src/utils/apiError';

export async function GET() {
  const result = await getCodespace();
  return result.kind === 'found'
    ? NextResponse.json({ state: result.codespace.state })
    : codespaceCtrlError(result);
}
