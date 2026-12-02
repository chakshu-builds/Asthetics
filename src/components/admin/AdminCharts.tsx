'use client';

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface TrendPoint {
  date: string;
  reservations: number;
  guests: number;
  cancelled: number;
}

export interface ZoneOccupancyPoint {
  zone: string;
  displayName: string;
  totalTables: number;
  reservedTables: number;
  availableTables: number;
  occupancyPercent: number;
}

export function AdminTrendChart({ data }: { data: TrendPoint[] }) {
  const formatted = data.map((d) => ({
    ...d,
    shortDate: d.date.slice(5),
  }));

  return (
    <div style={{ width: '100%', height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={formatted} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="forestFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#243B30" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#243B30" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#E4DFD3" vertical={false} />
          <XAxis
            dataKey="shortDate"
            tick={{ fontSize: 11, fill: '#4A534D' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: '#4A534D' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E4DFD3',
              borderRadius: '10px',
              fontSize: '12px',
              color: '#101512',
            }}
            itemStyle={{ color: '#101512' }}
          />
          <Area
            type="monotone"
            dataKey="guests"
            name="Expected covers"
            stroke="#857150"
            strokeWidth={2}
            fill="none"
          />
          <Area
            type="monotone"
            dataKey="reservations"
            name="Active bookings"
            stroke="#243B30"
            strokeWidth={2.2}
            fill="url(#forestFill)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AdminZoneOccupancyChart({ data }: { data: ZoneOccupancyPoint[] }) {
  return (
    <div style={{ width: '100%', height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E4DFD3" vertical={false} />
          <XAxis
            dataKey="displayName"
            tick={{ fontSize: 11, fill: '#4A534D' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            unit="%"
            tick={{ fontSize: 11, fill: '#4A534D' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E4DFD3',
              borderRadius: '10px',
              fontSize: '12px',
              color: '#101512',
            }}
          />
          <Bar
            dataKey="occupancyPercent"
            name="Occupancy %"
            fill="#243B30"
            radius={[6, 6, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
