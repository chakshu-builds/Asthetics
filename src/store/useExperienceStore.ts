import { create } from 'zustand';
import type {
  ActiveBookingConfirmation,
  AvailabilitySnapshot,
  DiningZone,
  ExperienceMode,
  LightingMode,
  LiveTableAvailability,
  QualityMode,
  ReservationPreviewState,
  Seat,
} from '@/types/asthetics';
import type { BarStoolSpec, WineBottleSpec } from '@/lib/barExperience';

export interface SceneControllerActions {
  goToZone: (zone: DiningZone) => Promise<void>;
  startTour: () => Promise<void>;
  stopTour: () => void;
  chooseSeat: (seat: Seat) => Promise<void>;
  sitAtBar: (stool: BarStoolSpec) => Promise<void>;
  inspectBottle: (bottle: WineBottleSpec) => Promise<void>;
  standUp: () => Promise<void>;
  cancelMovement: () => void;
  setMoveKey: (key: 'w' | 'a' | 's' | 'd', active: boolean) => void;
}

export interface CustomerBookingInput {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  specialRequests?: string;
}

interface ExperienceStoreState {
  // Asset & WebGL readiness
  loadPhase: 'loading' | 'ready' | 'error';
  loadProgress: number;
  loadStatus: string;
  loadError: string | null;

  // Navigation & camera state machine
  mode: ExperienceMode;
  activeZone: DiningZone;
  heroVisible: boolean;
  touring: boolean;
  seated: boolean;
  hoveredTableId: number | null;
  selectedSeat: Seat | null;
  selectedTableId: number | null;
  selectedBarStool: BarStoolSpec | null;
  selectedBottle: WineBottleSpec | null;

  // Scene data
  seats: Seat[];
  tables: Map<number, Seat[]>;

  // Environment & renderer settings
  lighting: LightingMode;
  quality: QualityMode;
  measuredFps: number | null;
  loadDurationMs: number | null;
  lowPerformanceFallback: boolean;

  // UI panels & feedback
  mapOpen: boolean;
  helpOpen: boolean;
  instruction: string;
  toast: { id: number; message: string } | null;

  // Reservation scheduling & live availability state
  reservation: ReservationPreviewState;
  availability: AvailabilitySnapshot;
  bookingLoading: boolean;
  bookingError: string | null;
  activeBooking: ActiveBookingConfirmation | null;

  // Scene controller bridge registered by the single R3F canvas
  controller: SceneControllerActions | null;

  // Actions
  setLoadingState: (progress: number, status: string) => void;
  setReady: (seats: Seat[], loadDurationMs: number) => void;
  setLoadError: (message: string) => void;
  setController: (controller: SceneControllerActions | null) => void;
  setMode: (mode: ExperienceMode) => void;
  setActiveZone: (zone: DiningZone) => void;
  setHeroVisible: (visible: boolean) => void;
  setTouring: (touring: boolean) => void;
  setSeatedState: (seated: boolean, seat: Seat | null) => void;
  setBarState: (stool: BarStoolSpec | null, bottle: WineBottleSpec | null) => void;
  setHoveredTableId: (tableId: number | null) => void;
  setLighting: (lighting: LightingMode) => void;
  toggleQuality: () => void;
  setQuality: (quality: QualityMode) => void;
  setMeasuredFps: (fps: number) => void;
  setLowPerformanceFallback: (fallback: boolean) => void;
  setMapOpen: (open: boolean) => void;
  setHelpOpen: (open: boolean) => void;
  setInstruction: (instruction: string) => void;
  notify: (message: string) => void;
  clearToast: () => void;
  updateReservation: (patch: Partial<ReservationPreviewState>) => void;
  fetchAvailability: () => Promise<void>;
  submitReservation: (customer: CustomerBookingInput) => Promise<void>;
  lookupReservation: (bookingReference: string, cancellationToken: string) => Promise<void>;
  cancelReservation: (bookingReference: string, cancellationToken: string) => Promise<void>;
  clearBookingState: () => void;
  submitReservationPreview: () => void;
}

function getDefaultDiningDate(): string {
  // Default to tomorrow if today is Monday (closed) or past evening service
  const d = new Date();
  if (d.getHours() >= 20 || d.getDay() === 1) {
    d.setDate(d.getDate() + 1);
  }
  if (d.getDay() === 1) {
    d.setDate(d.getDate() + 1);
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

let toastSequence = 0;
let availabilityRequestSeq = 0;

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

const INITIAL_AVAILABILITY: AvailabilitySnapshot = {
  status: 'idle',
  restaurantOpen: true,
  reason: null,
  timezone: 'Asia/Kolkata',
  durationMinutes: 120,
  summary: { total: 36, available: 36, reserved: 0, unavailable: 0 },
  tablesById: {},
  error: null,
};

export const useExperienceStore = create<ExperienceStoreState>((set, get) => ({
  loadPhase: 'loading',
  loadProgress: 0,
  loadStatus: 'Preparing your arrival…',
  loadError: null,

  mode: 'arrival',
  activeZone: 'arrival',
  heroVisible: true,
  touring: false,
  seated: false,
  hoveredTableId: null,
  selectedSeat: null,
  selectedTableId: null,
  selectedBarStool: null,
  selectedBottle: null,

  seats: [],
  tables: new Map(),

  lighting: 'sunset',
  quality: 'high',
  measuredFps: null,
  loadDurationMs: null,
  lowPerformanceFallback: false,

  mapOpen: false,
  helpOpen: false,
  instruction: 'Drag to look · Click the floor to walk',
  toast: null,

  reservation: {
    date: getDefaultDiningDate(),
    time: '19:00',
    guests: 2,
    seatId: null,
    tableId: null,
    submittedSummary: null,
  },
  availability: INITIAL_AVAILABILITY,
  bookingLoading: false,
  bookingError: null,
  activeBooking: null,

  controller: null,

  setLoadingState: (progress, status) =>
    set({
      loadProgress: Math.max(0, Math.min(100, Math.round(progress))),
      loadStatus: status,
    }),

  setReady: (seats, loadDurationMs) => {
    const tables = new Map<number, Seat[]>();
    for (const seat of seats) {
      const group = tables.get(seat.tableId);
      if (group) group.push(seat);
      else tables.set(seat.tableId, [seat]);
    }
    set({
      loadPhase: 'ready',
      loadProgress: 100,
      loadStatus: 'Experience ready',
      loadError: null,
      seats,
      tables,
      loadDurationMs,
    });
    void get().fetchAvailability();
  },

  setLoadError: (message) =>
    set({
      loadPhase: 'error',
      loadError: message,
      loadStatus: `Unable to open restaurant: ${message}`,
    }),

  setController: (controller) => set({ controller }),
  setMode: (mode) => set({ mode }),
  setActiveZone: (activeZone) => set({ activeZone }),
  setHeroVisible: (heroVisible) => set({ heroVisible }),
  setTouring: (touring) => set({ touring }),

  setSeatedState: (seated, seat) =>
    set((state) => ({
      seated,
      selectedSeat: seat,
      selectedTableId: seat ? seat.tableId : null,
      selectedBarStool: seat ? null : state.selectedBarStool,
      selectedBottle: seat ? null : state.selectedBottle,
      bookingError: null,
      reservation: seat
        ? {
            ...state.reservation,
            tableId: seat.tableId,
            seatId: seat.seatId,
            submittedSummary: null,
          }
        : {
            ...state.reservation,
            submittedSummary: null,
          },
    })),

  setBarState: (selectedBarStool, selectedBottle) =>
    set({
      selectedBarStool,
      selectedBottle,
      ...(selectedBarStool || selectedBottle
        ? { seated: false, selectedSeat: null, selectedTableId: null }
        : {}),
    }),

  setHoveredTableId: (hoveredTableId) => set({ hoveredTableId }),
  setLighting: (lighting) => set({ lighting }),

  toggleQuality: () =>
    set((state) => ({
      quality: state.quality === 'high' ? 'low' : 'high',
    })),

  setQuality: (quality) => set({ quality }),
  setMeasuredFps: (measuredFps) => set({ measuredFps }),
  setLowPerformanceFallback: (lowPerformanceFallback) => set({ lowPerformanceFallback }),

  setMapOpen: (open) => {
    set((state) => ({
      mapOpen: open,
      helpOpen: open ? false : state.helpOpen,
    }));
    if (open) {
      void get().fetchAvailability();
    }
  },

  setHelpOpen: (open) =>
    set((state) => ({
      helpOpen: open,
      mapOpen: open ? false : state.mapOpen,
    })),

  setInstruction: (instruction) => set({ instruction }),

  notify: (message) => {
    toastSequence += 1;
    set({ toast: { id: toastSequence, message } });
  },

  clearToast: () => set({ toast: null }),

  updateReservation: (patch) => {
    const prev = get().reservation;
    const scheduleChanged =
      (patch.date !== undefined && patch.date !== prev.date) ||
      (patch.time !== undefined && patch.time !== prev.time) ||
      (patch.guests !== undefined && patch.guests !== prev.guests);

    set((state) => ({
      bookingError: null,
      reservation: {
        ...state.reservation,
        ...patch,
      },
    }));

    if (scheduleChanged) {
      void get().fetchAvailability();
    }
  },

  fetchAvailability: async () => {
    const { reservation } = get();
    if (!reservation.date || !reservation.time) return;

    const seq = ++availabilityRequestSeq;
    set((state) => ({
      availability: {
        ...state.availability,
        status: 'loading',
        error: null,
      },
    }));

    try {
      const qs = new URLSearchParams({
        date: reservation.date,
        time: reservation.time,
        guests: String(reservation.guests),
      });
      const res = await fetch(`/api/availability?${qs.toString()}`, {
        cache: 'no-store',
      });
      const json = (await res.json()) as {
        data?: {
          restaurantOpen: boolean;
          reason: string | null;
          slot: { timezone: string; durationMinutes: number };
          summary: { total: number; available: number; reserved: number; unavailable: number };
          tables: LiveTableAvailability[];
        };
        error?: string;
      };

      if (seq !== availabilityRequestSeq) return;

      if (!res.ok || !json.data) {
        set((state) => ({
          availability: {
            ...state.availability,
            status: 'error',
            error: json.error || 'Unable to load availability',
          },
        }));
        return;
      }

      const tablesById: Record<number, LiveTableAvailability> = {};
      for (const item of json.data.tables) {
        tablesById[item.tableId] = item;
      }

      set({
        availability: {
          status: 'ready',
          restaurantOpen: json.data.restaurantOpen,
          reason: json.data.reason,
          timezone: json.data.slot.timezone,
          durationMinutes: json.data.slot.durationMinutes,
          summary: json.data.summary,
          tablesById,
          error: null,
        },
      });
    } catch {
      if (seq !== availabilityRequestSeq) return;
      set((state) => ({
        availability: {
          ...state.availability,
          status: 'error',
          error: 'Network error while checking live availability.',
        },
      }));
    }
  },

  submitReservation: async (customer) => {
    const { selectedSeat, reservation } = get();
    if (!selectedSeat) return;

    set({ bookingLoading: true, bookingError: null });
    const idempotencyKey = generateIdempotencyKey();

    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          tableId: selectedSeat.tableId,
          seatCode: selectedSeat.seatId,
          date: reservation.date,
          time: reservation.time,
          guests: reservation.guests,
          firstName: customer.firstName,
          lastName: customer.lastName,
          email: customer.email,
          phone: customer.phone || '',
          specialRequests: customer.specialRequests || undefined,
          idempotencyKey,
        }),
      });

      const json = (await res.json()) as {
        data?: ActiveBookingConfirmation;
        error?: string;
      };

      if (!res.ok || !json.data) {
        set({
          bookingLoading: false,
          bookingError: json.error || 'Unable to complete reservation.',
        });
        void get().fetchAvailability();
        return;
      }

      set({
        bookingLoading: false,
        bookingError: null,
        activeBooking: json.data,
        reservation: {
          ...reservation,
          tableId: selectedSeat.tableId,
          seatId: selectedSeat.seatId,
          submittedSummary: `Confirmed ${json.data.bookingReference} · ${json.data.tableNumber}`,
        },
      });

      get().notify(`Reservation confirmed: ${json.data.bookingReference}`);
      void get().fetchAvailability();
    } catch {
      set({
        bookingLoading: false,
        bookingError: 'Network error while submitting reservation.',
      });
    }
  },

  lookupReservation: async (bookingReference, cancellationToken) => {
    set({ bookingLoading: true, bookingError: null });
    try {
      const res = await fetch('/api/reservations/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingReference, cancellationToken }),
      });
      const json = (await res.json()) as {
        data?: ActiveBookingConfirmation;
        error?: string;
      };
      if (!res.ok || !json.data) {
        set({
          bookingLoading: false,
          bookingError: json.error || 'Reservation not found.',
        });
        return;
      }
      set({
        bookingLoading: false,
        bookingError: null,
        activeBooking: { ...json.data, cancellationToken },
      });
    } catch {
      set({
        bookingLoading: false,
        bookingError: 'Network error while looking up reservation.',
      });
    }
  },

  cancelReservation: async (bookingReference, cancellationToken) => {
    set({ bookingLoading: true, bookingError: null });
    try {
      const res = await fetch('/api/reservations/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingReference, cancellationToken }),
      });
      const json = (await res.json()) as {
        data?: { alreadyCancelled: boolean; reservation: ActiveBookingConfirmation };
        error?: string;
      };
      if (!res.ok || !json.data) {
        set({
          bookingLoading: false,
          bookingError: json.error || 'Unable to cancel reservation.',
        });
        return;
      }

      set({
        bookingLoading: false,
        bookingError: null,
        activeBooking: { ...json.data.reservation, cancellationToken },
      });
      get().notify(`Reservation ${bookingReference} cancelled`);
      void get().fetchAvailability();
    } catch {
      set({
        bookingLoading: false,
        bookingError: 'Network error while cancelling reservation.',
      });
    }
  },

  clearBookingState: () =>
    set((state) => ({
      activeBooking: null,
      bookingError: null,
      reservation: {
        ...state.reservation,
        submittedSummary: null,
      },
    })),

  submitReservationPreview: () => {
    const { selectedSeat, reservation } = get();
    if (!selectedSeat) return;
    const tableLabel = `Table ${String(selectedSeat.tableId).padStart(2, '0')}`;
    const guestLabel = reservation.guests === 1 ? '1 guest' : `${reservation.guests} guests`;
    const summary = `Preview: ${tableLabel} (${selectedSeat.seatId}) · ${guestLabel} · ${reservation.date} at ${reservation.time}.`;
    set({
      reservation: {
        ...reservation,
        tableId: selectedSeat.tableId,
        seatId: selectedSeat.seatId,
        submittedSummary: summary,
      },
    });
  },
}));
