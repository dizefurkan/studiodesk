import { useTranslations } from 'next-intl'
import { UserMenu } from './UserMenu'
import { TopBarClient } from './TopBarClient'
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher'
import { ThemeSwitcher } from '@/components/common/ThemeSwitcher'

interface TopBarProps {
  organizationName: string | null
  userName: string
  userEmail: string
  userRole: string
  initials: string
}

/**
 * Not async on purpose: the dashboard layout loads the data. An async server component here
 * made React give the menus below different ids on the server and in the browser (hydration error).
 */
export function TopBar({ organizationName, userName, userEmail, userRole, initials }: TopBarProps) {
  const t = useTranslations()

  const content = (
    <>
      {/* Right Section - Notifications & User Menu */}
      <div className="flex items-center gap-2 md:gap-4 ml-auto">
        {/* Language Switcher */}
        <LanguageSwitcher />
        <ThemeSwitcher />

        {/* Organization Name - Hide on mobile and tablet */}
        {organizationName && (
          <div className="hidden lg:block text-sm">
            <p className="text-muted-foreground/70 text-xs uppercase tracking-wider">{t('settings.organization')}</p>
            <p className="font-semibold text-foreground truncate">{organizationName}</p>
          </div>
        )}

        {/* Divider */}
        <div className="w-px h-6 md:h-8 bg-border hidden lg:block" />

        {/* User Profile Menu */}
        <UserMenu
          userName={userName}
          userEmail={userEmail}
          userRole={userRole}
          initials={initials}
        />
      </div>
    </>
  )

  return (
    <div className="flex h-full items-center gap-2 px-3 sm:px-4 md:gap-4 md:px-6 lg:px-8">
      <TopBarClient>{content}</TopBarClient>
    </div>
  )
}
