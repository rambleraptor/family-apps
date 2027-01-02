/**
 * Edit or delete an existing feeding or pumping entry.
 *
 * - Opens in the entry's recorded unit (`mL` or `oz`) without auto-converting.
 * - For `pending` entries (logged with `00` to stamp start time), starts
 *   with an empty focused volume field and offers a 1-tap `Mark volume forgotten`
 *   action to clear the reminder while keeping the timestamp and session count.
 */

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, HelpCircle, Trash2 } from 'lucide-react';
import { Button } from '@rambleraptor/homestead-core/shared/components/Button';
import { Input } from '@rambleraptor/homestead-core/shared/components/Input';
import { Modal } from '@rambleraptor/homestead-core/shared/components/Modal';
import { useToast } from '@rambleraptor/homestead-core/shared/components/ToastProvider';
import { Label } from '@rambleraptor/homestead-core/shared/components/ui/label';
import { Input as ShadcnInput } from '@rambleraptor/homestead-core/shared/components/ui/input';
import { cn } from '@rambleraptor/homestead-core/shared/lib/utils';
import {
  useCreateFeedingSession,
  useCreatePumpingSession,
  useDeleteFeedingSession,
  useDeletePumpingSession,
  useUpdateFeedingSession,
  useUpdatePumpingSession,
} from '../hooks/useBabyMutations';
import type { BabyLogEntry, BreastSide, VolumeUnit } from '../types';
import {
  breastLabel,
  breastShortLabel,
  formatBreastTime,
  formatCompactTime,
  formatMilkBagLabel,
  formatVolume,
  fromLocalDateTimeInput,
  ozToMl,
  toLocalDateTimeInput,
  unitLabel,
} from '../utils/schedule';

const DECIMAL_INPUT_RE = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

export interface EditSessionModalProps {
  entry: BabyLogEntry | null;
  onClose: () => void;
}

export function EditSessionModal({ entry, onClose }: EditSessionModalProps) {
  const updateFeeding = useUpdateFeedingSession();
  const deleteFeeding = useDeleteFeedingSession();
  const createFeeding = useCreateFeedingSession();

  const updatePumping = useUpdatePumpingSession();
  const deletePumping = useDeletePumpingSession();
  const createPumping = useCreatePumpingSession();

  const toast = useToast();
  const volumeInputRef = useRef<HTMLInputElement>(null);
  const copyResetTimerRef = useRef<number | null>(null);

  const [volume, setVolume] = useState('');
  const [unit, setUnit] = useState<VolumeUnit>('ml');
  const [dateTime, setDateTime] = useState('');
  const [duration, setDuration] = useState('');
  const [showBreastDetails, setShowBreastDetails] = useState(false);
  const [startingBreast, setStartingBreast] = useState<BreastSide | null>(null);
  const [leftBreastMinutes, setLeftBreastMinutes] = useState('');
  const [rightBreastMinutes, setRightBreastMinutes] = useState('');
  const [legacyBreastMinutes, setLegacyBreastMinutes] = useState<number | null>(null);
  const [breastVolume, setBreastVolume] = useState('');
  const [notes, setNotes] = useState('');
  const [copiedLabel, setCopiedLabel] = useState(false);
  const [volumeError, setVolumeError] = useState<string | undefined>();
  const [leftBreastMinutesError, setLeftBreastMinutesError] = useState<string | undefined>();
  const [rightBreastMinutesError, setRightBreastMinutesError] = useState<string | undefined>();
  const [breastVolumeError, setBreastVolumeError] = useState<string | undefined>();
  const [timeError, setTimeError] = useState<string | undefined>();
  const [durationError, setDurationError] = useState<string | undefined>();

  useEffect(() => {
    return () => {
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!entry) return;
    const hasBreast =
      entry.kind === 'feeding' &&
      ((entry.left_breast_minutes != null && entry.left_breast_minutes > 0) ||
        (entry.right_breast_minutes != null && entry.right_breast_minutes > 0) ||
        (entry.breast_minutes != null && entry.breast_minutes > 0) ||
        entry.breastDisplayVolume > 0);
    setVolume(
      entry.volumeStatus === 'recorded'
        ? String(entry.kind === 'feeding' ? entry.bottleDisplayVolume : entry.displayVolume)
        : '',
    );
    setUnit(entry.unit);
    const parsed = new Date(entry.at);
    setDateTime(Number.isNaN(parsed.getTime()) ? '' : toLocalDateTimeInput(parsed));
    setDuration(entry.duration_minutes != null ? String(entry.duration_minutes) : '');
    setShowBreastDetails(hasBreast);
    setStartingBreast(entry.kind === 'feeding' ? (entry.starting_breast ?? null) : null);
    setLeftBreastMinutes(
      entry.left_breast_minutes != null && entry.left_breast_minutes > 0
        ? String(entry.left_breast_minutes)
        : '',
    );
    setRightBreastMinutes(
      entry.right_breast_minutes != null && entry.right_breast_minutes > 0
        ? String(entry.right_breast_minutes)
        : '',
    );
    setLegacyBreastMinutes(
      entry.hasLegacyBreastMinutes && entry.breast_minutes != null && entry.breast_minutes > 0
        ? entry.breast_minutes
        : null,
    );
    setBreastVolume(
      entry.volumeStatus === 'recorded' && entry.breastDisplayVolume > 0
        ? String(entry.breastDisplayVolume)
        : '',
    );
    setNotes(entry.notes ?? '');
    setCopiedLabel(false);
    setVolumeError(undefined);
    setLeftBreastMinutesError(undefined);
    setRightBreastMinutesError(undefined);
    setBreastVolumeError(undefined);
    setTimeError(undefined);
    setDurationError(undefined);

    if (entry.volumeStatus === 'pending') {
      window.requestAnimationFrame(() => volumeInputRef.current?.focus());
    }
  }, [entry]);

  const liveFeedTotalPreview = useMemo(() => {
    if (!entry || entry.kind !== 'feeding' || !showBreastDetails) return null;
    const trimmedBreast = breastVolume.trim();
    if (!trimmedBreast || !DECIMAL_INPUT_RE.test(trimmedBreast)) return null;
    const parsedBreast = Number(trimmedBreast);
    if (!Number.isFinite(parsedBreast) || parsedBreast <= 0) return null;

    const trimmedBottle = volume.trim();
    if (trimmedBottle === '00') return null;
    const parsedBottle =
      trimmedBottle === ''
        ? 0
        : DECIMAL_INPUT_RE.test(trimmedBottle)
          ? Number(trimmedBottle)
          : NaN;
    if (!Number.isFinite(parsedBottle) || parsedBottle < 0) return null;

    const total = Math.round((parsedBottle + parsedBreast) * 100) / 100;
    return { total, bottle: parsedBottle, breast: parsedBreast };
  }, [entry, showBreastDetails, volume, breastVolume]);

  const milkBagLabel = useMemo(() => {
    if (!entry || entry.kind !== 'pumping') return '';
    const trimmedVol = volume.trim();
    if (!trimmedVol || trimmedVol === '00' || !DECIMAL_INPUT_RE.test(trimmedVol)) return '';
    const parsedVol = Number(trimmedVol);
    if (!Number.isFinite(parsedVol) || parsedVol < 0) return '';
    const iso = fromLocalDateTimeInput(dateTime);
    if (!iso) return '';
    return formatMilkBagLabel(iso, parsedVol, unit);
  }, [entry, volume, dateTime, unit]);

  const handleCopyLabel = async () => {
    if (!milkBagLabel) return;
    try {
      await navigator.clipboard.writeText(milkBagLabel);
      setCopiedLabel(true);
      toast.success('Copied bag label');
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
      }
      copyResetTimerRef.current = window.setTimeout(() => {
        setCopiedLabel(false);
        copyResetTimerRef.current = null;
      }, 2000);
    } catch (err) {
      toast.error(err);
    }
  };

  const validateTimeAndDuration = (): {
    timestamp: string;
    parsedDuration: number | null | undefined;
    parsedBreastMinutes: number | null | undefined;
    parsedLeftBreastMinutes: number | null | undefined;
    parsedRightBreastMinutes: number | null | undefined;
  } | null => {
    if (!entry) return null;
    const timestamp = fromLocalDateTimeInput(dateTime);
    if (!timestamp) {
      setTimeError('Enter a valid date and time');
      return null;
    }

    let parsedDuration: number | null | undefined;
    let parsedBreastMinutes: number | null | undefined;
    let parsedLeftBreastMinutes: number | null | undefined;
    let parsedRightBreastMinutes: number | null | undefined;
    if (entry.kind === 'feeding') {
      const trimmedDuration = duration.trim();
      if (trimmedDuration === '') {
        parsedDuration = null;
      } else {
        const n = Number(trimmedDuration);
        if (!Number.isFinite(n) || n < 0) {
          setDurationError('Enter a valid number of minutes');
          return null;
        }
        parsedDuration = Math.round(n);
      }

      const trimmedLeft = leftBreastMinutes.trim();
      if (trimmedLeft === '') {
        parsedLeftBreastMinutes = null;
      } else {
        const n = Number(trimmedLeft);
        if (!Number.isFinite(n) || n < 0) {
          setLeftBreastMinutesError('Enter valid minutes');
          return null;
        }
        const rounded = Math.round(n);
        parsedLeftBreastMinutes = rounded > 0 ? rounded : null;
      }

      const trimmedRight = rightBreastMinutes.trim();
      if (trimmedRight === '') {
        parsedRightBreastMinutes = null;
      } else {
        const n = Number(trimmedRight);
        if (!Number.isFinite(n) || n < 0) {
          setRightBreastMinutesError('Enter valid minutes');
          return null;
        }
        const rounded = Math.round(n);
        parsedRightBreastMinutes = rounded > 0 ? rounded : null;
      }

      if (parsedLeftBreastMinutes != null || parsedRightBreastMinutes != null) {
        parsedBreastMinutes = (parsedLeftBreastMinutes ?? 0) + (parsedRightBreastMinutes ?? 0);
      } else if (legacyBreastMinutes != null && legacyBreastMinutes > 0) {
        parsedBreastMinutes = legacyBreastMinutes;
      } else {
        parsedBreastMinutes = null;
      }
    }

    setTimeError(undefined);
    setDurationError(undefined);
    setLeftBreastMinutesError(undefined);
    setRightBreastMinutesError(undefined);
    return {
      timestamp,
      parsedDuration,
      parsedBreastMinutes,
      parsedLeftBreastMinutes,
      parsedRightBreastMinutes,
    };
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!entry) return;

    const isFeed = entry.kind === 'feeding';

    let parsedBreastVol = 0;
    if (isFeed) {
      const trimmedBreastVol = breastVolume.trim();
      if (trimmedBreastVol !== '') {
        const n = Number(trimmedBreastVol);
        if (!DECIMAL_INPUT_RE.test(trimmedBreastVol) || !Number.isFinite(n) || n < 0) {
          setBreastVolumeError(`Enter a valid volume in ${unitLabel(unit)}`);
          return;
        }
        parsedBreastVol = n;
      }
    }

    const common = validateTimeAndDuration();
    if (!common) return;

    const trimmedVol = volume.trim();
    const hasBreastData =
      isFeed &&
      (parsedBreastVol > 0 ||
        (common.parsedBreastMinutes != null && common.parsedBreastMinutes > 0) ||
        startingBreast !== null);
    const keepUnknown =
      trimmedVol === '' && parsedBreastVol === 0 && entry.volumeStatus === 'unknown';
    const isPendingPlaceholder = trimmedVol === '00';

    let parsedPrimaryVol = 0;
    if (!keepUnknown && !isPendingPlaceholder) {
      if (trimmedVol === '' && hasBreastData) {
        parsedPrimaryVol = 0;
      } else {
        parsedPrimaryVol = Number(trimmedVol);
        if (
          trimmedVol === '' ||
          !DECIMAL_INPUT_RE.test(trimmedVol) ||
          !Number.isFinite(parsedPrimaryVol) ||
          parsedPrimaryVol < 0
        ) {
          setVolumeError(`Enter a valid volume in ${unitLabel(unit)}`);
          return;
        }
      }
    }

    setVolumeError(undefined);
    setBreastVolumeError(undefined);

    const totalDisplayVol = Math.round((parsedPrimaryVol + parsedBreastVol) * 100) / 100;

    const volumePatch = keepUnknown
      ? {
          unit: 'ml' as const,
          volume_oz: null,
          volume_ml: 0,
          volume_status: 'unknown' as const,
        }
      : isPendingPlaceholder
        ? {
            unit: 'ml' as const,
            volume_oz: null,
            volume_ml: 0,
            volume_status: 'pending' as const,
          }
        : unit === 'oz'
          ? {
              unit: 'oz' as const,
              volume_oz: totalDisplayVol,
              volume_ml: ozToMl(totalDisplayVol),
              volume_status: 'recorded' as const,
            }
          : {
              unit: 'ml' as const,
              volume_oz: null,
              volume_ml: Math.round(totalDisplayVol * 10) / 10,
              volume_status: 'recorded' as const,
            };

    const breastVolumePatch =
      keepUnknown || isPendingPlaceholder || parsedBreastVol <= 0
        ? { breast_volume_ml: null, breast_volume_oz: null }
        : unit === 'oz'
          ? {
              breast_volume_oz: Math.round(parsedBreastVol * 100) / 100,
              breast_volume_ml: ozToMl(parsedBreastVol),
            }
          : {
              breast_volume_oz: null,
              breast_volume_ml: Math.round(parsedBreastVol * 10) / 10,
            };

    const trimmedNotes = notes.trim();
    try {
      if (isFeed) {
        await updateFeeding.mutateAsync({
          id: entry.id,
          data: {
            fed_at: common.timestamp,
            ...volumePatch,
            ...breastVolumePatch,
            duration_minutes: common.parsedDuration,
            breast_minutes: common.parsedBreastMinutes,
            left_breast_minutes: common.parsedLeftBreastMinutes,
            right_breast_minutes: common.parsedRightBreastMinutes,
            starting_breast: startingBreast,
            notes: trimmedNotes ? trimmedNotes : null,
          },
        });
      } else {
        await updatePumping.mutateAsync({
          id: entry.id,
          data: {
            pumped_at: common.timestamp,
            ...volumePatch,
            notes: trimmedNotes ? trimmedNotes : null,
          },
        });
      }
      const savedBreastTime = isFeed
        ? formatBreastTime({
            left_breast_minutes: common.parsedLeftBreastMinutes ?? undefined,
            right_breast_minutes: common.parsedRightBreastMinutes ?? undefined,
            breast_minutes: common.parsedBreastMinutes ?? undefined,
          })
        : null;
      toast.success(
        keepUnknown
          ? 'Saved changes'
          : isPendingPlaceholder
            ? 'Marked as needing volume'
            : totalDisplayVol === 0 && savedBreastTime
              ? `Updated (${savedBreastTime})`
              : totalDisplayVol === 0 && isFeed && startingBreast
                ? `Updated (started ${breastShortLabel(startingBreast)})`
                : `Updated to ${formatVolume(totalDisplayVol)} ${unitLabel(unit)}`,
      );
      onClose();
    } catch {
      // Failure toast is handled globally by MutationCache (queryClient.ts).
    }
  };

  const handleMarkUnknown = async () => {
    if (!entry) return;
    const common = validateTimeAndDuration();
    if (!common) return;

    const trimmedNotes = notes.trim();
    try {
      if (entry.kind === 'feeding') {
        await updateFeeding.mutateAsync({
          id: entry.id,
          data: {
            fed_at: common.timestamp,
            unit: 'ml',
            volume_ml: 0,
            volume_oz: null,
            breast_volume_ml: null,
            breast_volume_oz: null,
            volume_status: 'unknown',
            duration_minutes: common.parsedDuration,
            breast_minutes: common.parsedBreastMinutes,
            left_breast_minutes: common.parsedLeftBreastMinutes,
            right_breast_minutes: common.parsedRightBreastMinutes,
            starting_breast: startingBreast,
            notes: trimmedNotes ? trimmedNotes : null,
          },
        });
      } else {
        await updatePumping.mutateAsync({
          id: entry.id,
          data: {
            pumped_at: common.timestamp,
            unit: 'ml',
            volume_ml: 0,
            volume_oz: null,
            volume_status: 'unknown',
            notes: trimmedNotes ? trimmedNotes : null,
          },
        });
      }
      toast.success('Marked volume as forgotten');
      onClose();
    } catch {
      // Failure toast is handled globally by MutationCache (queryClient.ts).
    }
  };

  const handleDelete = async () => {
    if (!entry) return;
    const {
      kind,
      id,
      at,
      volume_ml,
      unit: entryUnit,
      displayVolume,
      volumeStatus,
      duration_minutes,
      breast_minutes,
      left_breast_minutes,
      right_breast_minutes,
      breastVolumeMl,
      breastDisplayVolume,
      starting_breast: existingStartingBreast,
      notes: existingNotes,
    } = entry;

    const restoreVolume =
      volumeStatus !== 'recorded'
        ? { unit: 'ml' as const, volume_ml: 0, volume_status: volumeStatus }
        : entryUnit === 'oz'
          ? {
              unit: 'oz' as const,
              volume_oz: displayVolume,
              volume_ml,
              volume_status: 'recorded' as const,
            }
          : { unit: 'ml' as const, volume_ml, volume_status: 'recorded' as const };

    const restoreBreast =
      kind === 'feeding'
        ? {
            ...(breast_minutes != null && breast_minutes > 0 ? { breast_minutes } : {}),
            ...(left_breast_minutes != null && left_breast_minutes > 0
              ? { left_breast_minutes }
              : {}),
            ...(right_breast_minutes != null && right_breast_minutes > 0
              ? { right_breast_minutes }
              : {}),
            ...(existingStartingBreast ? { starting_breast: existingStartingBreast } : {}),
            ...(volumeStatus === 'recorded' && breastVolumeMl > 0
              ? entryUnit === 'oz'
                ? { breast_volume_ml: breastVolumeMl, breast_volume_oz: breastDisplayVolume }
                : { breast_volume_ml: breastVolumeMl }
              : {}),
          }
        : {};

    const label =
      volumeStatus === 'pending'
        ? 'pending'
        : volumeStatus === 'unknown'
          ? 'forgotten'
          : `${formatVolume(displayVolume)} ${unitLabel(entryUnit)}`;

    try {
      if (kind === 'feeding') {
        await deleteFeeding.mutateAsync(id);
        onClose();
        toast.undo(`Deleted ${label} feed (${formatCompactTime(at)})`, () => {
          createFeeding.mutate({
            fed_at: at,
            ...restoreVolume,
            ...restoreBreast,
            ...(duration_minutes !== undefined ? { duration_minutes } : {}),
            ...(existingNotes ? { notes: existingNotes } : {}),
          });
        });
      } else {
        await deletePumping.mutateAsync(id);
        onClose();
        toast.undo(`Deleted ${label} pump (${formatCompactTime(at)})`, () => {
          createPumping.mutate({
            pumped_at: at,
            ...restoreVolume,
            ...(existingNotes ? { notes: existingNotes } : {}),
          });
        });
      }
    } catch {
      // Failure toast is handled globally by MutationCache (queryClient.ts).
    }
  };

  const saving = updateFeeding.isPending || updatePumping.isPending;
  const deleting = deleteFeeding.isPending || deletePumping.isPending;
  const busy = saving || deleting;

  const isFeeding = entry?.kind === 'feeding';
  const title =
    entry?.volumeStatus === 'pending'
      ? isFeeding
        ? 'Add Feeding Volume'
        : 'Add Pumping Volume'
      : isFeeding
        ? 'Edit Feeding'
        : 'Edit Pumping Session';

  return (
    <Modal isOpen={entry !== null} onClose={onClose} title={title}>
      {entry && (
        <form
          onSubmit={(e) => void handleSave(e)}
          data-testid="baby-edit-form"
          className="space-y-4"
          noValidate
        >
          <div className="w-full space-y-2">
            <Label htmlFor="edit-baby-volume">
              {isFeeding && showBreastDetails ? 'Bottle volume' : 'Volume'}
            </Label>
            <div className="relative">
              <ShadcnInput
                ref={volumeInputRef}
                id="edit-baby-volume"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={volume}
                placeholder={
                  entry.volumeStatus === 'recorded'
                    ? isFeeding && showBreastDetails
                      ? '0'
                      : undefined
                    : 'Enter volume'
                }
                onChange={(e) => {
                  setVolume(e.target.value);
                  if (volumeError) setVolumeError(undefined);
                }}
                data-testid="baby-edit-volume"
                className={cn(
                  'pr-12',
                  volumeError && 'border-red-500 focus-visible:ring-red-500',
                )}
              />
              <button
                type="button"
                onClick={() => setUnit((u) => (u === 'ml' ? 'oz' : 'ml'))}
                aria-label={`Volume unit ${unitLabel(unit)}. Tap to switch.`}
                title={`Switch to ${unit === 'ml' ? 'oz' : 'mL'}`}
                data-testid="baby-edit-unit-toggle"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md bg-gray-100 px-2 py-1 text-xs font-semibold text-brand-navy hover:bg-gray-200 transition-colors"
              >
                {unitLabel(unit)}
              </button>
            </div>
            {volumeError && <p className="text-sm text-red-600">{volumeError}</p>}

            {entry.volumeStatus === 'unknown' ? (
              <p className="text-xs text-brand-slate" data-testid="baby-edit-unknown-note">
                Volume marked forgotten — enter a number above if you remember it.
              </p>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleMarkUnknown()}
                data-testid="baby-edit-mark-unknown"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-slate hover:text-brand-navy transition-colors"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Forgot the amount? Mark volume forgotten
              </button>
            )}
          </div>

          {isFeeding && (
            <div className="space-y-1.5">
              <span className="block text-sm font-medium text-brand-navy">
                Starting breast (optional)
              </span>
              <div
                role="group"
                aria-label="Starting breast"
                className="inline-flex rounded-xl border border-gray-200 bg-gray-50 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setStartingBreast(null)}
                  aria-pressed={startingBreast === null}
                  data-testid="baby-edit-breast-none"
                  className={cn(
                    'inline-flex h-8 items-center justify-center rounded-lg px-3 text-xs font-medium transition-colors',
                    startingBreast === null
                      ? 'bg-white text-brand-navy shadow-sm'
                      : 'text-brand-slate hover:text-brand-navy',
                  )}
                >
                  None
                </button>
                {(['left', 'right'] as const).map((side) => {
                  const isSelected = startingBreast === side;
                  return (
                    <button
                      key={side}
                      type="button"
                      onClick={() => setStartingBreast((cur) => (cur === side ? null : side))}
                      aria-pressed={isSelected}
                      data-testid={`baby-edit-breast-${side}`}
                      className={cn(
                        'inline-flex h-8 items-center justify-center rounded-lg px-3.5 text-xs font-semibold transition-colors',
                        isSelected
                          ? 'bg-accent-terracotta text-white shadow-sm'
                          : 'text-brand-slate hover:text-brand-navy',
                      )}
                    >
                      {breastLabel(side)} ({breastShortLabel(side)})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {isFeeding && (
            <div className="rounded-xl border border-gray-200 bg-gray-50/60">
              <button
                type="button"
                onClick={() => setShowBreastDetails((prev) => !prev)}
                aria-expanded={showBreastDetails}
                data-testid="baby-edit-breast-toggle"
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-brand-navy hover:text-accent-terracotta transition-colors"
              >
                <span>Breastfeed details (time &amp; volume)</span>
                {showBreastDetails ? (
                  <ChevronUp className="w-3.5 h-3.5 text-brand-slate" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-brand-slate" />
                )}
              </button>

              {showBreastDetails && (
                <div
                  data-testid="baby-edit-breast-panel"
                  className="border-t border-gray-200/80 px-3 py-3 space-y-2.5"
                >
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-baby-left-breast-minutes" className="text-xs">
                        Left breast (min)
                      </Label>
                      <ShadcnInput
                        id="edit-baby-left-breast-minutes"
                        type="number"
                        inputMode="numeric"
                        min="0"
                        step="1"
                        value={leftBreastMinutes}
                        placeholder="Optional"
                        onChange={(e) => {
                          setLeftBreastMinutes(e.target.value);
                          if (leftBreastMinutesError) setLeftBreastMinutesError(undefined);
                        }}
                        data-testid="baby-edit-left-breast-minutes"
                        className={cn(
                          leftBreastMinutesError && 'border-red-500 focus-visible:ring-red-500',
                        )}
                      />
                      {leftBreastMinutesError && (
                        <p className="text-xs text-red-600">{leftBreastMinutesError}</p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="edit-baby-right-breast-minutes" className="text-xs">
                        Right breast (min)
                      </Label>
                      <ShadcnInput
                        id="edit-baby-right-breast-minutes"
                        type="number"
                        inputMode="numeric"
                        min="0"
                        step="1"
                        value={rightBreastMinutes}
                        placeholder="Optional"
                        onChange={(e) => {
                          setRightBreastMinutes(e.target.value);
                          if (rightBreastMinutesError) setRightBreastMinutesError(undefined);
                        }}
                        data-testid="baby-edit-right-breast-minutes"
                        className={cn(
                          rightBreastMinutesError && 'border-red-500 focus-visible:ring-red-500',
                        )}
                      />
                      {rightBreastMinutesError && (
                        <p className="text-xs text-red-600">{rightBreastMinutesError}</p>
                      )}
                    </div>
                  </div>

                  {legacyBreastMinutes != null &&
                    !leftBreastMinutes.trim() &&
                    !rightBreastMinutes.trim() && (
                      <div
                        data-testid="baby-edit-legacy-breast-minutes"
                        className="flex items-center justify-between gap-2 text-xs text-brand-slate"
                      >
                        <span>
                          Previously logged: {legacyBreastMinutes}m total on breast (enter L/R above
                          to split)
                        </span>
                        <button
                          type="button"
                          onClick={() => setLegacyBreastMinutes(null)}
                          data-testid="baby-edit-clear-legacy-breast-minutes"
                          className="shrink-0 font-medium text-brand-navy hover:text-accent-terracotta transition-colors"
                        >
                          Clear
                        </button>
                      </div>
                    )}

                  <div className="space-y-1.5">
                    <Label htmlFor="edit-baby-breast-volume" className="text-xs">
                      Breast volume
                    </Label>
                    <div className="relative">
                      <ShadcnInput
                        id="edit-baby-breast-volume"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={breastVolume}
                        placeholder="Optional"
                        onChange={(e) => {
                          setBreastVolume(e.target.value);
                          if (breastVolumeError) setBreastVolumeError(undefined);
                        }}
                        data-testid="baby-edit-breast-volume"
                        className={cn(
                          'pr-10',
                          breastVolumeError && 'border-red-500 focus-visible:ring-red-500',
                        )}
                      />
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-brand-slate">
                        {unitLabel(unit)}
                      </span>
                    </div>
                    {breastVolumeError && (
                      <p className="text-xs text-red-600">{breastVolumeError}</p>
                    )}
                  </div>

                  {liveFeedTotalPreview && (
                    <p
                      data-testid="baby-edit-total-preview"
                      className="text-xs text-brand-slate"
                    >
                      Total:{' '}
                      <span className="font-semibold text-brand-navy">
                        {formatVolume(liveFeedTotalPreview.total)} {unitLabel(unit)}
                      </span>{' '}
                      ({formatVolume(liveFeedTotalPreview.bottle)} bottle +{' '}
                      {formatVolume(liveFeedTotalPreview.breast)} breast)
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <Input
            id="edit-baby-time"
            label={isFeeding ? 'Start Time' : 'Date & Time'}
            type="datetime-local"
            value={dateTime}
            onChange={(e) => {
              setDateTime(e.target.value);
              if (timeError) setTimeError(undefined);
            }}
            error={timeError}
            data-testid="baby-edit-time"
          />

          {isFeeding && (
            <Input
              id="edit-baby-duration"
              label="Duration (minutes, optional)"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={duration}
              onChange={(e) => {
                setDuration(e.target.value);
                if (durationError) setDurationError(undefined);
              }}
              placeholder="Optional"
              error={durationError}
              data-testid="baby-edit-duration"
            />
          )}

          <Input
            id="edit-baby-notes"
            label="Notes (optional)"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional note"
            data-testid="baby-edit-notes"
          />

          {!isFeeding && milkBagLabel && (
            <div
              data-testid="baby-edit-label-box"
              className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50/80 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wide text-brand-slate">
                  Bag label
                </p>
                <pre
                  data-testid="baby-edit-label-preview"
                  className="mt-0.5 font-mono text-xs leading-snug text-brand-navy whitespace-pre"
                >
                  {milkBagLabel}
                </pre>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleCopyLabel()}
                data-testid="baby-edit-copy-label"
                className="shrink-0"
              >
                {copiedLabel ? (
                  <Check className="w-3.5 h-3.5 text-green-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedLabel ? 'Copied' : 'Copy'}
              </Button>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={() => void handleDelete()}
              data-testid="baby-edit-delete"
            >
              <Trash2 className="w-4 h-4" />
              Delete
            </Button>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={onClose}
                data-testid="baby-edit-cancel"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy} data-testid="baby-edit-save">
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
