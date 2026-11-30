import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { createAdminSupabaseClient } from '@/lib/supabase-admin'
import { getPlan } from '@/lib/plans'

export const dynamic = 'force-dynamic'

/** The signed-in student's plan and its features, for showing or locking features on screen */
export async function GET() {
  const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser()
  if (!user) return NextResponse.json({ planId: null }, { status: 401 })
  return NextResponse.json(await getPlan(createAdminSupabaseClient(), user.id))
}
