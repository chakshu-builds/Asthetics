export type Vec3Tuple = [number, number, number];
export type XZTuple = [number, number];

export type SeatZone = 'Window' | 'Dining' | 'Terrace' | 'Sunset';
export type DiningZone = 'arrival' | 'hall' | 'bar' | 'terrace' | 'sunset';
export type LightingMode = 'sunset' | 'day' | 'night';
export type QualityMode = 'high' | 'low';
export type ExperienceMode =
  | 'arrival'
  | 'exploring'
  | 'walking'
  | 'transitioning'
  | 'seated'
  | 'touring';

export interface Seat {
  tableId: number;
  seatId: string;
  zone: SeatZone;
  position: Vec3Tuple;
  lookAt: Vec3Tuple;
}

export interface SeatCoordinatesPayload {
  units: string;
  coordinates: string;
  tableCount: number;
  seats: Seat[];
}

export interface TourRoutePayload {
  routes: XZTuple[][];
  seat: Seat;
}

export interface ReservationPreviewState {
  date: string;
  time: string;
  guests: number;
  seatId: string | null;
  tableId: number | null;
  submittedSummary: string | null;
}

export type TableAvailabilityState = 'available' | 'reserved' | 'unavailable';

export interface LiveTableAvailability {
  tableId: number;
  displayNumber: string;
  zone: SeatZone;
  zoneName: string;
  capacity: number;
  status: TableAvailabilityState;
  reason: string | null;
}

export interface AvailabilitySnapshot {
  status: 'idle' | 'loading' | 'ready' | 'error';
  restaurantOpen: boolean;
  reason: string | null;
  timezone: string;
  durationMinutes: number;
  summary: {
    total: number;
    available: number;
    reserved: number;
    unavailable: number;
  };
  tablesById: Record<number, LiveTableAvailability>;
  error: string | null;
}

export interface ActiveBookingConfirmation {
  bookingReference: string;
  cancellationToken?: string;
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED';
  tableId: number;
  tableNumber: string;
  zone: SeatZone;
  zoneName: string;
  seatCodePreference: string | null;
  guests: number;
  date: string;
  time: string;
  timezone: string;
  durationMinutes: number;
  cancelledAt: string | null;
}
