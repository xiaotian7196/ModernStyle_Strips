import type { Bay, Facility } from '../types';

export const createVatsimFacility = (airport: { icao: string; name: string }): Facility => {
  const bays: Bay[] = [
    {
      id: `${airport.icao}-GROUND`,
      name: 'Ground',
      short: 'GND',
      facilityId: airport.icao,
      external: false,
      racks: Array.from({ length: 4 }, (_, index) => ({
        id: `${airport.icao}-GROUND-R${index + 1}`,
        items: [],
      })),
    },
  ];

  return {
    id: airport.icao,
    name: airport.name,
    type: 'ATCT',
    cwt: false,
    printers: 'single',
    vatsim: true,
    bays,
  };
};
