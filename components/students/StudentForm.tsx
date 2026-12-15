'use client'

import { useRouter } from '@/i18n/navigation'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { formatCurrency } from '@/lib/utils/format'
import type { PaymentCard } from '@/lib/actions/payment-cards.actions'
import { createStudent, updateStudent } from '@/lib/actions/students.actions'
import { Textarea } from '@/components/ui/textarea'
import { DatePicker } from '@/components/common/DatePicker'
import { format } from 'date-fns'
import { X } from 'lucide-react'
import type { Database } from '@/lib/types/database.types'

type Student = Database['public']['Tables']['students']['Row']

// Fallback schema for type inference
type StudentFormValues = z.infer<ReturnType<typeof createStudentSchema>>

// Schema factory that uses translations
function createStudentSchema(t: ReturnType<typeof useTranslations>) {
  return z.object({
    firstName: z.string().min(2, t('validation.firstNameMinLength')),
    lastName: z.string().min(2, t('validation.lastNameMinLength')),
    // Optional: students who came from Instagram / WhatsApp often have none
    email: z.union([z.literal(''), z.string().trim().email(t('validation.invalidEmail'))]),
    phone: z.string().optional(),
    notes: z.string().optional(),
    messagesOptOut: z.boolean(),
    birthDate: z.string(),
    gender: z.enum(['', 'female', 'male']),
    paymentCardId: z.string(),
  })
}

interface StudentFormProps {
  student?: Student
  /** The studio's payment cards; the payment method field only shows when there are some */
  paymentCards?: Pick<PaymentCard, 'id' | 'name' | 'visit_fee'>[]
}

export function StudentForm({ student, paymentCards = [] }: StudentFormProps) {
  const { currency } = useOrganizationPrefs()
  const tx = useTranslations('studentForm')
  const tf = useTranslations('forms')
  const t = useTranslations()
  const router = useRouter()
  const [isLoading, setIsLoading] = useState(false)
  const [generalError, setGeneralError] = useState<string | null>(null)

  const studentSchema = createStudentSchema(t)

  const form = useForm<StudentFormValues>({
    resolver: zodResolver(studentSchema),
    defaultValues: {
      firstName: student?.first_name || '',
      lastName: student?.last_name || '',
      email: student?.email || '',
      phone: student?.phone || '',
      notes: student?.notes || '',
      messagesOptOut: student?.messages_opt_out ?? false,
      birthDate: student?.birth_date ?? '',
      gender: student?.gender === 'female' || student?.gender === 'male' ? student.gender : '',
      paymentCardId: student?.payment_card_id ?? '',
    },
  })

  async function onSubmit(data: StudentFormValues) {
    setIsLoading(true)
    setGeneralError(null)

    try {
      const result = student
        ? await updateStudent(student.id, {
            firstName: data.firstName,
            lastName: data.lastName,
            email: data.email || null,
            phone: data.phone || null,
            notes: data.notes || null,
            messagesOptOut: data.messagesOptOut,
            birthDate: data.birthDate || null,
            gender: data.gender || null,
            paymentCardId: data.paymentCardId || null,
          })
        : await createStudent({
            firstName: data.firstName,
            lastName: data.lastName,
            email: data.email || null,
            phone: data.phone,
            notes: data.notes,
            messagesOptOut: data.messagesOptOut,
            birthDate: data.birthDate || null,
            gender: data.gender || null,
            paymentCardId: data.paymentCardId || null,
          })

      if (result.error) {
        setGeneralError(result.error)
      } else if (result.success) {
        console.log('Student form result:', result)
        console.log('Redirecting to /dashboard/students')
        router.push('/dashboard/students')
      }
    } catch (error) {
      console.error('Form error:', error)
      setGeneralError(tf('unexpectedError'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Card className="border-border w-full max-w-2xl">
      <div className="p-3 sm:p-4 md:p-6 lg:p-8">
        <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground mb-2">
          {student ? t('students.editStudent') : t('students.addNew')}
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground mb-4 md:mb-6">
          {student ? t('students.updateInformationMessage') : t('students.addNewStudentMessage')}
        </p>

        {generalError && (
          <div className="mb-4 md:mb-6 p-3 md:p-4 bg-destructive/10 text-destructive rounded-lg border border-destructive/30 text-sm">{generalError}</div>
        )}

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 md:space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-6">
              <FormField
                control={form.control}
                name="firstName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('auth.firstName')}</FormLabel>
                    <FormControl>
                      <Input placeholder={tf('firstNamePlaceholder')} disabled={isLoading} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="lastName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('auth.lastName')}</FormLabel>
                    <FormControl>
                      <Input placeholder={tf('lastNamePlaceholder')} disabled={isLoading} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{tf('emailOptional')}</FormLabel>
                  <FormControl>
                    <Input placeholder={tf('emailPlaceholder')} type="email" disabled={isLoading} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="phone"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('students.phone')}</FormLabel>
                  <FormControl>
                    <Input placeholder={tf('phonePlaceholder')} disabled={isLoading} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="birthDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel htmlFor="birth-date">{tx('birthDate')}</FormLabel>
                  <div className="flex items-center gap-1">
                    <DatePicker
                      id="birth-date"
                      className="w-full sm:w-64"
                      value={field.value ? new Date(`${field.value}T00:00:00`) : undefined}
                      onDateChange={(date) => field.onChange(format(date, 'yyyy-MM-dd'))}
                      placeholder={tx('birthDatePlaceholder')}
                      captionLayout="dropdown"
                      startMonth={new Date(1930, 0)}
                      endMonth={new Date()}
                      disabled={(date) => date > new Date()}
                    />
                    {field.value && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={tx('clearBirthDate')}
                        onClick={() => field.onChange('')}
                      >
                        <X />
                      </Button>
                    )}
                  </div>
                  <FieldDescription>{tx('birthDateHint')}</FieldDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="gender"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{tx('gender')}</FormLabel>
                  <FormControl>
                    <RadioGroup
                      value={field.value}
                      onValueChange={field.onChange}
                      disabled={isLoading}
                      className="flex flex-wrap gap-4"
                    >
                      {(['female', 'male', ''] as const).map((g) => (
                        <Field key={g || 'none'} orientation="horizontal" className="w-auto">
                          <RadioGroupItem value={g} id={`gender-${g || 'none'}`} />
                          <FieldLabel htmlFor={`gender-${g || 'none'}`} className="font-normal">
                            {g ? t(`whatsapp.gender.${g}`) : tx('genderUnset')}
                          </FieldLabel>
                        </Field>
                      ))}
                    </RadioGroup>
                  </FormControl>
                  <FieldDescription>{tx('genderHint')}</FieldDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {paymentCards.length > 0 && (
              <FormField
                control={form.control}
                name="paymentCardId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel htmlFor="payment-method">{tx('paymentMethod')}</FormLabel>
                    <FormControl>
                      <NativeSelect id="payment-method" className="w-full sm:w-72" disabled={isLoading} {...field}>
                        <NativeSelectOption value="">{tx('paymentPackages')}</NativeSelectOption>
                        {paymentCards.map((c) => (
                          <NativeSelectOption key={c.id} value={c.id}>
                            {tx('paymentCardOption', { name: c.name, fee: formatCurrency(Number(c.visit_fee), currency) })}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </FormControl>
                    <FieldDescription>{tx('paymentMethodHint')}</FieldDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{tf('notesOptional')}</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder={tx('notesPlaceholder')}
                      disabled={isLoading}
                      rows={4}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="messagesOptOut"
              render={({ field }) => (
                <FormItem>
                  <Field orientation="horizontal">
                    <FormControl>
                      <Switch
                        id="messages-opt-out"
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        disabled={isLoading}
                      />
                    </FormControl>
                    <FieldContent>
                      <FieldLabel htmlFor="messages-opt-out">{t('messages.optOut.label')}</FieldLabel>
                      <FieldDescription>{t('messages.optOut.description')}</FieldDescription>
                    </FieldContent>
                  </Field>
                </FormItem>
              )}
            />

            <div className="flex flex-col sm:flex-row gap-2 sm:gap-4 pt-4 md:pt-6">
              <Button
                type="submit"
                disabled={isLoading}
                className="w-full sm:w-auto text-sm md:text-base h-9 md:h-10"
              >
                {isLoading ? t('common.saving') : student ? t('students.updateStudent') : t('students.createStudent')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => router.back()}
                disabled={isLoading}
                className="border-border w-full sm:w-auto text-sm md:text-base h-9 md:h-10"
              >
                {t('common.cancel')}
              </Button>
            </div>
          </form>
        </Form>
      </div>
    </Card>
  )
}
