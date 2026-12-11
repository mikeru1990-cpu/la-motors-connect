import {NextResponse} from 'next/server';
import {releaseIdentity} from '../../../lib/release-health';
export const dynamic='force-dynamic';
export async function GET(){return NextResponse.json(releaseIdentity(),{headers:{'Cache-Control':'no-store, max-age=0'}})}
