import { redirect } from '@/i18n/navigation'
import { getLocale } from 'next-intl/server'
import { Sidebar } from '@/components/layout/Sidebar'
import { TopBar } from '@/components/layout/TopBar'
import { SidebarProvider } from '@/lib/context/SidebarContext'
import { OrganizationPrefsProvider } from '@/lib/context/OrganizationPrefsContext'
import { toBusinessType } from '@/lib/business/types'
import { getCurrentUser, getCurrentUserProfile, getUserRoleInOrganization } from '@/lib/auth/getCurrentUser'
import { getInitials } from '@/lib/utils/format'
import { getOrganization } from '@/lib/auth/getOrganization'
import { isPlatformAdmin } from '@/lib/auth/platformAdmin'
import { mustChangePassword } from '@/lib/auth/passwordPolicy'
import { Suspense } from 'react'
import { NotesDockLoader } from '@/components/notes/NotesDockLoader'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getCurrentUser()

  if (!user) {
    redirect({ href: '/login', locale: await getLocale() })
  }

  if (mustChangePassword(user)) {
    redirect({ href: '/change-password', locale: await getLocale() })
  }

  const organization = await getOrganization()

  if (!organization) {
    redirect({ href: (await isPlatformAdmin(user.id)) ? '/backoffice' : '/no-access', locale: await getLocale() })
  }

  if (organization.is_active === false) {
    redirect({ href: '/no-access?reason=suspended', locale: await getLocale() })
  }

  const [userProfile, userRoleData] = await Promise.all([
    getCurrentUserProfile(),
    getUserRoleInOrganization(organization.id),
  ])
  const userName = userProfile?.full_name || user.email || 'User'

  return (
    <OrganizationPrefsProvider
      value={{
        weekStartDay: organization.week_start_day ?? 1,
        currency: organization.currency ?? 'TRY',
        businessType: toBusinessType(organization.business_type),
      }}
    >
    <SidebarProvider>
      <div className="flex h-screen bg-background print:block print:h-auto">
        {/* Sidebar - Always rendered, handles responsive visibility internally */}
        <Sidebar />

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden w-full print:overflow-visible">
        {/* Top Bar */}
        <header className="bg-background border-b border-border h-14 md:h-16 print:hidden">
          <TopBar
            organizationName={organization.name}
            userName={userName}
            userEmail={user.email || ''}
            userRole={userRoleData?.role || 'staff'}
            initials={getInitials(userName)}
          />
        </header>

        {/* Page Content - Responsive padding */}
        <main className="flex-1 overflow-auto p-3 pb-20! sm:p-4 md:p-6 lg:p-8 print:overflow-visible print:p-0!">
          {children}
        </main>
      </div>
      <Suspense fallback={null}>
        <NotesDockLoader />
      </Suspense>
    </div>
    </SidebarProvider>
    </OrganizationPrefsProvider>
  )
}
