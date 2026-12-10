import { zodResolver } from '@hookform/resolvers/zod'
import { CircleAlert, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { FieldError } from '@/components/common/FieldError'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/lib/api/client'
import { cn } from '@/lib/utils'
import { useOutletTypes, useProposeOutlet, useRegions, useSaveOutlet } from '../api'
import { type OutletFormInput, outletFormSchema } from '../schemas'
import { type Outlet, type OutletProposal, SALE_MODES } from '../types'
import { SimilarOutletsNotice } from './SimilarOutletsNotice'
import { LocationPicker } from '@/components/common/map/LocationPicker'
import { CustomFieldInputs } from '@/features/setting/components/CustomFields'
import { customFieldDefaults } from '@/features/setting/custom-fields'

interface Props {
  /** Empty = add a new outlet */
  outlet?: Outlet
  onSaved?: (outlet: Outlet) => void
  onCancel: () => void
  /**
   * OT-05: a sales proposes a new outlet from the field instead of saving one.
   * No visit cycle (the office decides), a note for the office, and the
   * similar-name check is left to the office.
   */
  onProposed?: (proposal: OutletProposal) => void
}

function defaults(outlet?: Outlet): OutletFormInput {
  return {
    name: outlet?.name ?? '',
    outlet_type_id: outlet?.outlet_type?.id ?? '',
    region_id: outlet?.region?.id ?? '',
    district: outlet?.district ?? '',
    address: outlet?.address ?? '',
    whatsapp_number: outlet?.whatsapp_number ?? '',
    sale_mode: outlet?.sale_mode.value ?? 'consignment',
    visit_cycle_days: outlet?.visit_cycle_days?.toString() ?? '',
    is_active: outlet?.is_active ?? true,
    custom_fields: customFieldDefaults(outlet?.custom_fields),
    location: outlet?.location
      ? {
          latitude: outlet.location.latitude,
          longitude: outlet.location.longitude,
          source: outlet.location.source ?? 'manual',
          accuracy_m: outlet.location.accuracy_m,
        }
      : null,
  }
}

/** Server field names of the point (SaveOutletRequest) → the one form field */
const LOCATION_FIELDS = ['latitude', 'longitude', 'location_source', 'location_accuracy_m']

function formField(field: string): keyof OutletFormInput | null {
  if (LOCATION_FIELDS.includes(field)) return 'location'
  if (field in defaults() || field.startsWith('custom_fields.')) return field as keyof OutletFormInput
  return null
}

/** OT-01 add/change outlet. Labels above fields, errors say how to fix (UI guide §7.5). */
export function OutletForm({ outlet, onSaved, onCancel, onProposed }: Props) {
  const regions = useRegions()
  const outletTypes = useOutletTypes()
  const saveOutlet = useSaveOutlet(outlet?.id)
  const propose = useProposeOutlet()
  const proposing = onProposed !== undefined
  const save = proposing ? propose : saveOutlet
  const [note, setNote] = useState('')
  const [locationDraftInvalid, setLocationDraftInvalid] = useState(false)
  const {
    register,
    handleSubmit,
    control,
    setValue,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<OutletFormInput>({
    resolver: zodResolver(outletFormSchema),
    defaultValues: defaults(outlet),
    mode: 'onTouched',
  })

  const onError = (error: Error) => {
    // Show server validation messages under their own fields
    if (error instanceof ApiError) {
      for (const [field, messages] of Object.entries(error.fieldErrors)) {
        const target = formField(field)
        if (target) setError(target, { message: messages[0] })
      }
    }
  }

  const submit = handleSubmit((input) => {
    // Typed coordinates that cannot be read yet: say so instead of saving without them
    if (locationDraftInvalid) {
      document.getElementById('location-latitude')?.focus()
      return
    }
    if (proposing) propose.mutate({ ...input, note }, { onSuccess: onProposed, onError })
    else saveOutlet.mutate(input, { onSuccess: onSaved, onError })
  })

  const [name, regionId, district, saleMode, isActive, location] = useWatch({
    control,
    name: ['name', 'region_id', 'district', 'sale_mode', 'is_active', 'location'],
  })
  const hasFieldErrors = save.error instanceof ApiError && Object.keys(save.error.fieldErrors).length > 0
  const formError = save.error && !hasFieldErrors ? save.error.message : null

  const field = (id: keyof OutletFormInput) => ({
    id,
    'aria-invalid': !!errors[id],
    'aria-describedby': errors[id] ? `${id}-error` : undefined,
  })

  return (
    <form onSubmit={submit} noValidate className="flex max-w-[720px] flex-col gap-5 pb-24 sm:pb-0">
      {formError && (
        <p role="alert" className="flex items-start gap-2 rounded-md bg-danger-soft px-4 py-3 text-danger-text">
          <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          {formError}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="name" className="text-base">
          Nama outlet (wajib)
        </Label>
        <Input {...field('name')} autoComplete="off" {...register('name')} />
        <FieldError id="name-error" message={errors.name?.message} />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="outlet_type_id" className="text-base">
            Jenis outlet (wajib)
          </Label>
          <NativeSelect {...field('outlet_type_id')} {...register('outlet_type_id')}>
            <option value="">Pilih jenis</option>
            {outletTypes.data?.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </NativeSelect>
          <FieldError id="outlet_type_id-error" message={errors.outlet_type_id?.message} />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="region_id" className="text-base">
            Kabupaten/kota (wajib)
          </Label>
          <NativeSelect {...field('region_id')} {...register('region_id')}>
            <option value="">Pilih kabupaten/kota</option>
            {regions.data?.map((region) => (
              <option key={region.id} value={region.id}>
                {region.name}
              </option>
            ))}
          </NativeSelect>
          <FieldError id="region_id-error" message={errors.region_id?.message} />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="district" className="text-base">
          Kecamatan (wajib)
        </Label>
        <Input {...field('district')} autoComplete="off" {...register('district')} />
        <FieldError id="district-error" message={errors.district?.message} />
      </div>

      {!proposing && (
        <SimilarOutletsNotice name={name} region_id={regionId} district={district} except_id={outlet?.id} />
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="address" className="text-base">
          Alamat
        </Label>
        <Textarea {...field('address')} rows={3} {...register('address')} />
        <FieldError id="address-error" message={errors.address?.message} />
      </div>

      {/* OT-08: where the outlet is, for the outlet map and directions */}
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-1 text-base font-medium">Titik lokasi</legend>
        <p className="text-sm text-muted-foreground">
          {proposing
            ? 'Saat di toko, tekan "Pakai lokasi saya" supaya kantor tahu letak outlet ini.'
            : 'Tidak wajib. Dipakai untuk Peta outlet dan petunjuk arah ke toko.'}
        </p>
        <LocationPicker
          value={location}
          onChange={(next) => {
            setValue('location', next, { shouldDirty: true })
            clearErrors('location')
          }}
          onDraftInvalid={setLocationDraftInvalid}
          error={errors.location?.message}
        />
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="whatsapp_number" className="text-base">
            Nomor WA pemilik
          </Label>
          <Input
            {...field('whatsapp_number')}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="0812…"
            {...register('whatsapp_number')}
          />
          <FieldError id="whatsapp_number-error" message={errors.whatsapp_number?.message} />
        </div>

        {!proposing && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="visit_cycle_days" className="text-base">
              Siklus kunjungan (hari)
            </Label>
            <Input
              {...field('visit_cycle_days')}
              inputMode="numeric"
              placeholder="Ikut Pengaturan"
              {...register('visit_cycle_days')}
            />
            <FieldError id="visit_cycle_days-error" message={errors.visit_cycle_days?.message} />
          </div>
        )}
      </div>

      {/* 3 options → buttons, not a dropdown (UI guide §7.5) */}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-base font-medium">Cara jual (wajib)</legend>
        <div className="grid grid-cols-3 gap-2">
          {SALE_MODES.map((mode) => (
            <label
              key={mode.value}
              className={cn(
                'flex h-12 cursor-pointer items-center justify-center rounded-md border px-2 text-center font-medium sm:h-10',
                'has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50',
                saleMode === mode.value ? 'choice-on' : 'choice',
              )}
            >
              <input type="radio" value={mode.value} className="sr-only" {...register('sale_mode')} />
              {mode.label}
            </label>
          ))}
        </div>
        <FieldError id="sale_mode-error" message={errors.sale_mode?.message} />
      </fieldset>

      {/* FP-06: not on a sales proposal; the office fills them in after checking */}
      {!proposing && <CustomFieldInputs entity="outlet" register={register} errors={errors} />}

      {proposing && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="proposal-note" className="text-base">
            Catatan untuk admin
          </Label>
          <Textarea
            id="proposal-note"
            rows={2}
            maxLength={255}
            placeholder="Misalnya: pemilik minta dititipi madu, dekat pasar Gading"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      )}

      {outlet && (
        <label className="flex min-h-12 items-center gap-3">
          <input
            type="checkbox"
            className="size-5 accent-[var(--primary)]"
            checked={isActive}
            onChange={(event) => setValue('is_active', event.target.checked, { shouldDirty: true })}
          />
          <span>
            Outlet aktif
            <span className="block text-sm text-muted-foreground">
              Outlet nonaktif tidak muncul di daftar kunjungan sales.
            </span>
          </span>
        </label>
      )}

      <div className="fixed inset-x-0 bottom-16 z-10 flex gap-3 border-t border-border bg-card p-3 sm:static sm:justify-end sm:border-0 sm:bg-transparent sm:p-0">
        <Button type="button" variant="outline" className="hidden sm:inline-flex" onClick={onCancel}>
          Batal
        </Button>
        <Button type="submit" size="cta" className="sm:h-10 sm:w-auto" disabled={save.isPending}>
          {save.isPending && <LoaderCircle className="size-5 animate-spin" aria-hidden />}
          {proposing ? 'Kirim usulan' : outlet ? 'Simpan perubahan' : 'Simpan outlet'}
        </Button>
      </div>
    </form>
  )
}
