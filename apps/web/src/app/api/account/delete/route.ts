import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { createAdminSupabaseClient } from '@/lib/supabase-admin'

/**
 * Deletes the signed-in student's account and everything linked to it (see
 * supabase/delete-account-2026-11-30.sql). The student must type DELETE to confirm.
 */
export async function POST(req: NextRequest) {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 })

  const body = await req.json().catch(() => null)
  if (body?.confirm !== 'DELETE') {
    return NextResponse.json({ error: 'Type DELETE to confirm.' }, { status: 400 })
  }

  const db = createAdminSupabaseClient()
  // 1) Everything not removed automatically with the login
  const { error: dataError } = await db.rpc('delete_user_data', { p_user_id: user.id })
  if (dataError) {
    console.error('Account deletion (data) failed:', dataError.message)
    return NextResponse.json({ error: 'Could not delete your account. Nothing was removed; please try again.' }, { status: 500 })
  }
  // 2) The login itself; profile, subscription, payments, usage and alert settings go with it
  const { error: authError } = await db.auth.admin.deleteUser(user.id)
  if (authError) {
    console.error('Account deletion (login) failed:', authError.message)
    return NextResponse.json({ error: 'Your data was removed, but the login could not be deleted. Please write to us so we can finish it.' }, { status: 500 })
  }
  await supabase.auth.signOut().catch(() => {})
  return NextResponse.json({ ok: true })
}
