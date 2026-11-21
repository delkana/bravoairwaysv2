// Bravo Airways v2 - historical / economic data tables, January 1981 - December 2031.
//
// Conventions
//   * Annual series are plain objects keyed by year with one value for EVERY year 1981..2031.
//   * 1981-2025 follow the historical record (rounded; shape and magnitude, not audit-grade).
//     2026-2031 are smooth projections - the game layers its own noise and random shocks on top.
//   * Money is nominal US dollars unless a field name says otherwise.
//   * Region codes: US, CA, MEX, CARIB, CAM, SAM, EUR, MEA, ASIA, OCE.
//   * "9999" in the Open Skies tables means "never" (route authority always required).

const DOMESTIC = ['US', 'CA'];
const INTL = ['MEX', 'CARIB', 'CAM', 'SAM', 'EUR', 'MEA', 'ASIA', 'OCE'];
const LA_AREA = ['LAX', 'BUR', 'LGB', 'ONT', 'SNA'];

// ---------------------------------------------------------------------------------------------
// 1. CPI - US consumer price index (CPI-U annual average), normalised so 2020 = 1.000.
//    Unitless. Multiply a "2020 dollars" amount by CPI[year] to get nominal dollars.
//    Projection: ~2.4 %/yr after 2026.
// ---------------------------------------------------------------------------------------------
export const CPI = {
  1981: 0.351, 1982: 0.373, 1983: 0.385, 1984: 0.401, 1985: 0.416,
  1986: 0.423, 1987: 0.439, 1988: 0.457, 1989: 0.479, 1990: 0.505,
  1991: 0.526, 1992: 0.542, 1993: 0.558, 1994: 0.573, 1995: 0.589,
  1996: 0.606, 1997: 0.620, 1998: 0.630, 1999: 0.644, 2000: 0.665,
  2001: 0.684, 2002: 0.695, 2003: 0.711, 2004: 0.730, 2005: 0.755,
  2006: 0.779, 2007: 0.801, 2008: 0.832, 2009: 0.829, 2010: 0.843,
  2011: 0.869, 2012: 0.887, 2013: 0.900, 2014: 0.915, 2015: 0.916,
  2016: 0.927, 2017: 0.947, 2018: 0.970, 2019: 0.988, 2020: 1.000,
  2021: 1.047, 2022: 1.131, 2023: 1.177, 2024: 1.212, 2025: 1.245,
  2026: 1.279, 2027: 1.310, 2028: 1.341, 2029: 1.373, 2030: 1.406,
  2031: 1.440,
};

// ---------------------------------------------------------------------------------------------
// 2. FUEL - average price paid by US airlines for jet fuel, NOMINAL US dollars per US gallon,
//    annual average (into-plane, roughly the DOT Form 41 system average).
// ---------------------------------------------------------------------------------------------
export const FUEL = {
  1981: 1.04, 1982: 0.97, 1983: 0.88, 1984: 0.84, 1985: 0.80,
  1986: 0.55, 1987: 0.55, 1988: 0.52, 1989: 0.60, 1990: 0.77,
  1991: 0.67, 1992: 0.62, 1993: 0.59, 1994: 0.54, 1995: 0.55,
  1996: 0.65, 1997: 0.63, 1998: 0.50, 1999: 0.53, 2000: 0.81,
  2001: 0.78, 2002: 0.71, 2003: 0.85, 2004: 1.16, 2005: 1.66,
  2006: 1.97, 2007: 2.10, 2008: 3.07, 2009: 1.90, 2010: 2.24,
  2011: 2.87, 2012: 3.10, 2013: 2.98, 2014: 2.77, 2015: 1.75,
  2016: 1.45, 2017: 1.68, 2018: 2.17, 2019: 2.00, 2020: 1.45,
  2021: 2.02, 2022: 3.35, 2023: 2.85, 2024: 2.55, 2025: 2.30,
  2026: 2.40, 2027: 2.48, 2028: 2.56, 2029: 2.65, 2030: 2.74,
  2031: 2.83,
};

// ---------------------------------------------------------------------------------------------
// 3. FUEL_MONTHLY_SPIKES - multipliers applied ON TOP of FUEL[year] for well-known intra-year
//    moves. Months not listed are x1.0. (Monthly price = FUEL[year] * mult.)
// ---------------------------------------------------------------------------------------------
export const FUEL_MONTHLY_SPIKES = [
  // 1986 oil-price collapse: the year opens near 1985 prices and slides to a summer trough.
  { ym: '1986-01', mult: 1.40 },
  { ym: '1986-02', mult: 1.22 },
  { ym: '1986-03', mult: 1.08 },
  { ym: '1986-07', mult: 0.82 },
  // 1990-91 Gulf War: quiet first half, then Iraq invades Kuwait (2 Aug 1990); peak October.
  { ym: '1990-06', mult: 0.80 },
  { ym: '1990-07', mult: 0.80 },
  { ym: '1990-08', mult: 1.15 },
  { ym: '1990-09', mult: 1.50 },
  { ym: '1990-10', mult: 1.85 },
  { ym: '1990-11', mult: 1.65 },
  { ym: '1990-12', mult: 1.40 },
  { ym: '1991-01', mult: 1.35 },
  { ym: '1991-02', mult: 1.10 },
  // 1998-99 trough (crude near $11) and the late-2000 run-up.
  { ym: '1999-02', mult: 0.78 },
  { ym: '2000-11', mult: 1.20 },
  // Post-9/11 demand collapse.
  { ym: '2001-12', mult: 0.72 },
  // Hurricanes Katrina/Rita knock out Gulf Coast refineries.
  { ym: '2005-09', mult: 1.22 },
  { ym: '2005-10', mult: 1.28 },
  // 2008: climb to the July record (~$4/gal spot), then collapse with the financial crisis.
  { ym: '2008-01', mult: 0.88 },
  { ym: '2008-05', mult: 1.15 },
  { ym: '2008-06', mult: 1.27 },
  { ym: '2008-07', mult: 1.30 },
  { ym: '2008-08', mult: 1.12 },
  { ym: '2008-10', mult: 0.88 },
  { ym: '2008-11', mult: 0.68 },
  { ym: '2008-12', mult: 0.55 },
  { ym: '2009-01', mult: 0.80 },
  { ym: '2009-02', mult: 0.72 },
  { ym: '2009-03', mult: 0.72 },
  // Late-2014 shale / OPEC collapse and the early-2016 bottom.
  { ym: '2014-12', mult: 0.78 },
  { ym: '2016-01', mult: 0.72 },
  { ym: '2016-02', mult: 0.72 },
  // COVID-19: normal prices in January, then the April-May 2020 collapse.
  { ym: '2020-01', mult: 1.35 },
  { ym: '2020-04', mult: 0.50 },
  { ym: '2020-05', mult: 0.55 },
  { ym: '2020-06', mult: 0.75 },
  // 2022: Russia invades Ukraine; jet crack spreads hit records in May-June.
  { ym: '2022-01', mult: 0.78 },
  { ym: '2022-05', mult: 1.25 },
  { ym: '2022-06', mult: 1.25 },
];

// ---------------------------------------------------------------------------------------------
// 4. BASE_RATE - benchmark annual interest rate, percent, for good-credit corporate borrowing
//    (roughly the US prime rate, blended toward long corporate yields in the extremes).
//    The game adds a credit spread per airline on top.
// ---------------------------------------------------------------------------------------------
export const BASE_RATE = {
  1981: 16.5, 1982: 14.5, 1983: 11.0, 1984: 12.0, 1985: 10.5,
  1986: 8.75, 1987: 8.5, 1988: 9.5, 1989: 10.75, 1990: 10.0,
  1991: 8.75, 1992: 6.75, 1993: 6.5, 1994: 7.25, 1995: 8.75,
  1996: 8.25, 1997: 8.5, 1998: 8.25, 1999: 8.0, 2000: 8.5,
  2001: 7.0, 2002: 5.0, 2003: 4.5, 2004: 4.5, 2005: 6.0,
  2006: 7.75, 2007: 7.5, 2008: 5.5, 2009: 4.25, 2010: 4.0,
  2011: 3.75, 2012: 3.5, 2013: 3.5, 2014: 3.5, 2015: 3.75,
  2016: 3.75, 2017: 4.25, 2018: 4.9, 2019: 5.0, 2020: 3.5,
  2021: 3.25, 2022: 5.0, 2023: 8.0, 2024: 8.25, 2025: 7.4,
  2026: 6.9, 2027: 6.5, 2028: 6.25, 2029: 6.0, 2030: 6.0,
  2031: 6.0,
};

// ---------------------------------------------------------------------------------------------
// 5. TRAFFIC - underlying passenger-demand index per market region, 2019 = 1.000, at constant
//    real fares. Includes the long-run trend (income, population, propensity to fly) but
//    EXCLUDES recessions and sharp shocks, which are modelled by EVENTS - so the series is
//    deliberately smooth through 1982, 1991, 2001, 2009 and 2020.
//    US = US domestic; CA = Canada domestic + transborder; all others = North America <-> region.
// ---------------------------------------------------------------------------------------------
export const TRAFFIC = {
  US: {
    1981: 0.310, 1982: 0.327, 1983: 0.346, 1984: 0.365, 1985: 0.385,
    1986: 0.406, 1987: 0.429, 1988: 0.453, 1989: 0.477, 1990: 0.500,
    1991: 0.522, 1992: 0.544, 1993: 0.566, 1994: 0.588, 1995: 0.610,
    1996: 0.633, 1997: 0.658, 1998: 0.682, 1999: 0.704, 2000: 0.720,
    2001: 0.732, 2002: 0.741, 2003: 0.750, 2004: 0.757, 2005: 0.765,
    2006: 0.772, 2007: 0.778, 2008: 0.784, 2009: 0.791, 2010: 0.800,
    2011: 0.813, 2012: 0.832, 2013: 0.853, 2014: 0.877, 2015: 0.900,
    2016: 0.925, 2017: 0.952, 2018: 0.978, 2019: 1.000, 2020: 1.015,
    2021: 1.033, 2022: 1.054, 2023: 1.076, 2024: 1.098, 2025: 1.120,
    2026: 1.141, 2027: 1.162, 2028: 1.184, 2029: 1.205, 2030: 1.227,
    2031: 1.250,
  },
  CA: {
    1981: 0.300, 1982: 0.309, 1983: 0.318, 1984: 0.328, 1985: 0.340,
    1986: 0.356, 1987: 0.377, 1988: 0.400, 1989: 0.423, 1990: 0.440,
    1991: 0.452, 1992: 0.461, 1993: 0.469, 1994: 0.478, 1995: 0.490,
    1996: 0.507, 1997: 0.530, 1998: 0.555, 1999: 0.579, 2000: 0.600,
    2001: 0.616, 2002: 0.630, 2003: 0.642, 2004: 0.655, 2005: 0.670,
    2006: 0.686, 2007: 0.703, 2008: 0.721, 2009: 0.740, 2010: 0.760,
    2011: 0.783, 2012: 0.808, 2013: 0.835, 2014: 0.863, 2015: 0.890,
    2016: 0.918, 2017: 0.947, 2018: 0.975, 2019: 1.000, 2020: 1.020,
    2021: 1.041, 2022: 1.062, 2023: 1.084, 2024: 1.107, 2025: 1.130,
    2026: 1.154, 2027: 1.178, 2028: 1.203, 2029: 1.228, 2030: 1.254,
    2031: 1.280,
  },
  EUR: {
    1981: 0.220, 1982: 0.236, 1983: 0.253, 1984: 0.271, 1985: 0.290,
    1986: 0.310, 1987: 0.332, 1988: 0.354, 1989: 0.377, 1990: 0.400,
    1991: 0.422, 1992: 0.443, 1993: 0.464, 1994: 0.486, 1995: 0.510,
    1996: 0.539, 1997: 0.573, 1998: 0.608, 1999: 0.639, 2000: 0.660,
    2001: 0.672, 2002: 0.681, 2003: 0.689, 2004: 0.696, 2005: 0.705,
    2006: 0.715, 2007: 0.724, 2008: 0.735, 2009: 0.746, 2010: 0.760,
    2011: 0.778, 2012: 0.800, 2013: 0.825, 2014: 0.853, 2015: 0.880,
    2016: 0.909, 2017: 0.941, 2018: 0.972, 2019: 1.000, 2020: 1.022,
    2021: 1.045, 2022: 1.068, 2023: 1.091, 2024: 1.115, 2025: 1.140,
    2026: 1.165, 2027: 1.191, 2028: 1.217, 2029: 1.244, 2030: 1.272,
    2031: 1.300,
  },
  ASIA: {
    1981: 0.120, 1982: 0.133, 1983: 0.147, 1984: 0.163, 1985: 0.180,
    1986: 0.200, 1987: 0.223, 1988: 0.248, 1989: 0.275, 1990: 0.300,
    1991: 0.325, 1992: 0.349, 1993: 0.374, 1994: 0.397, 1995: 0.420,
    1996: 0.442, 1997: 0.462, 1998: 0.483, 1999: 0.502, 2000: 0.520,
    2001: 0.537, 2002: 0.553, 2003: 0.568, 2004: 0.583, 2005: 0.600,
    2006: 0.618, 2007: 0.636, 2008: 0.655, 2009: 0.676, 2010: 0.700,
    2011: 0.730, 2012: 0.765, 2013: 0.804, 2014: 0.844, 2015: 0.880,
    2016: 0.912, 2017: 0.943, 2018: 0.972, 2019: 1.000, 2020: 1.025,
    2021: 1.051, 2022: 1.077, 2023: 1.103, 2024: 1.131, 2025: 1.160,
    2026: 1.190, 2027: 1.222, 2028: 1.255, 2029: 1.289, 2030: 1.324,
    2031: 1.360,
  },
  OCE: {
    1981: 0.200, 1982: 0.215, 1983: 0.232, 1984: 0.250, 1985: 0.270,
    1986: 0.295, 1987: 0.326, 1988: 0.361, 1989: 0.394, 1990: 0.420,
    1991: 0.439, 1992: 0.455, 1993: 0.469, 1994: 0.484, 1995: 0.500,
    1996: 0.519, 1997: 0.541, 1998: 0.563, 1999: 0.584, 2000: 0.600,
    2001: 0.612, 2002: 0.621, 2003: 0.630, 2004: 0.639, 2005: 0.650,
    2006: 0.663, 2007: 0.677, 2008: 0.692, 2009: 0.710, 2010: 0.730,
    2011: 0.755, 2012: 0.787, 2013: 0.822, 2014: 0.857, 2015: 0.890,
    2016: 0.920, 2017: 0.948, 2018: 0.976, 2019: 1.000, 2020: 1.020,
    2021: 1.041, 2022: 1.062, 2023: 1.084, 2024: 1.107, 2025: 1.130,
    2026: 1.154, 2027: 1.178, 2028: 1.203, 2029: 1.228, 2030: 1.254,
    2031: 1.280,
  },
  MEX: {
    1981: 0.180, 1982: 0.189, 1983: 0.198, 1984: 0.209, 1985: 0.220,
    1986: 0.233, 1987: 0.249, 1988: 0.266, 1989: 0.283, 1990: 0.300,
    1991: 0.315, 1992: 0.330, 1993: 0.345, 1994: 0.361, 1995: 0.380,
    1996: 0.404, 1997: 0.433, 1998: 0.465, 1999: 0.495, 2000: 0.520,
    2001: 0.539, 2002: 0.556, 2003: 0.571, 2004: 0.585, 2005: 0.600,
    2006: 0.614, 2007: 0.626, 2008: 0.638, 2009: 0.652, 2010: 0.670,
    2011: 0.694, 2012: 0.726, 2013: 0.762, 2014: 0.801, 2015: 0.840,
    2016: 0.879, 2017: 0.920, 2018: 0.961, 2019: 1.000, 2020: 1.035,
    2021: 1.071, 2022: 1.107, 2023: 1.145, 2024: 1.182, 2025: 1.220,
    2026: 1.257, 2027: 1.295, 2028: 1.332, 2029: 1.370, 2030: 1.409,
    2031: 1.450,
  },
  CARIB: {
    1981: 0.180, 1982: 0.193, 1983: 0.208, 1984: 0.223, 1985: 0.240,
    1986: 0.258, 1987: 0.278, 1988: 0.300, 1989: 0.321, 1990: 0.340,
    1991: 0.357, 1992: 0.372, 1993: 0.387, 1994: 0.402, 1995: 0.420,
    1996: 0.441, 1997: 0.466, 1998: 0.492, 1999: 0.518, 2000: 0.540,
    2001: 0.558, 2002: 0.574, 2003: 0.590, 2004: 0.605, 2005: 0.620,
    2006: 0.635, 2007: 0.650, 2008: 0.665, 2009: 0.681, 2010: 0.700,
    2011: 0.723, 2012: 0.751, 2013: 0.783, 2014: 0.816, 2015: 0.850,
    2016: 0.886, 2017: 0.926, 2018: 0.965, 2019: 1.000, 2020: 1.028,
    2021: 1.057, 2022: 1.087, 2023: 1.118, 2024: 1.149, 2025: 1.180,
    2026: 1.210, 2027: 1.239, 2028: 1.269, 2029: 1.298, 2030: 1.329,
    2031: 1.360,
  },
  CAM: {
    1981: 0.140, 1982: 0.147, 1983: 0.154, 1984: 0.161, 1985: 0.170,
    1986: 0.180, 1987: 0.191, 1988: 0.203, 1989: 0.216, 1990: 0.230,
    1991: 0.245, 1992: 0.262, 1993: 0.280, 1994: 0.300, 1995: 0.320,
    1996: 0.342, 1997: 0.366, 1998: 0.391, 1999: 0.417, 2000: 0.440,
    2001: 0.461, 2002: 0.481, 2003: 0.500, 2004: 0.519, 2005: 0.540,
    2006: 0.562, 2007: 0.584, 2008: 0.608, 2009: 0.633, 2010: 0.660,
    2011: 0.691, 2012: 0.725, 2013: 0.763, 2014: 0.801, 2015: 0.840,
    2016: 0.879, 2017: 0.920, 2018: 0.961, 2019: 1.000, 2020: 1.035,
    2021: 1.070, 2022: 1.104, 2023: 1.140, 2024: 1.175, 2025: 1.210,
    2026: 1.245, 2027: 1.279, 2028: 1.313, 2029: 1.348, 2030: 1.383,
    2031: 1.420,
  },
  SAM: {
    1981: 0.160, 1982: 0.167, 1983: 0.174, 1984: 0.181, 1985: 0.190,
    1986: 0.201, 1987: 0.213, 1988: 0.227, 1989: 0.243, 1990: 0.260,
    1991: 0.280, 1992: 0.302, 1993: 0.327, 1994: 0.353, 1995: 0.380,
    1996: 0.408, 1997: 0.439, 1998: 0.470, 1999: 0.498, 2000: 0.520,
    2001: 0.534, 2002: 0.545, 2003: 0.555, 2004: 0.565, 2005: 0.580,
    2006: 0.602, 2007: 0.632, 2008: 0.667, 2009: 0.705, 2010: 0.740,
    2011: 0.774, 2012: 0.810, 2013: 0.846, 2014: 0.880, 2015: 0.910,
    2016: 0.935, 2017: 0.957, 2018: 0.978, 2019: 1.000, 2020: 1.022,
    2021: 1.045, 2022: 1.070, 2023: 1.096, 2024: 1.122, 2025: 1.150,
    2026: 1.179, 2027: 1.209, 2028: 1.240, 2029: 1.273, 2030: 1.306,
    2031: 1.340,
  },
  MEA: {
    1981: 0.080, 1982: 0.085, 1983: 0.089, 1984: 0.094, 1985: 0.100,
    1986: 0.106, 1987: 0.114, 1988: 0.122, 1989: 0.131, 1990: 0.140,
    1991: 0.150, 1992: 0.161, 1993: 0.173, 1994: 0.186, 1995: 0.200,
    1996: 0.214, 1997: 0.230, 1998: 0.246, 1999: 0.263, 2000: 0.280,
    2001: 0.297, 2002: 0.313, 2003: 0.329, 2004: 0.348, 2005: 0.370,
    2006: 0.397, 2007: 0.429, 2008: 0.466, 2009: 0.507, 2010: 0.550,
    2011: 0.597, 2012: 0.651, 2013: 0.709, 2014: 0.766, 2015: 0.820,
    2016: 0.869, 2017: 0.915, 2018: 0.959, 2019: 1.000, 2020: 1.035,
    2021: 1.069, 2022: 1.103, 2023: 1.138, 2024: 1.174, 2025: 1.210,
    2026: 1.248, 2027: 1.286, 2028: 1.325, 2029: 1.365, 2030: 1.407,
    2031: 1.450,
  },
};

// ---------------------------------------------------------------------------------------------
// 6. YIELD - REAL (inflation-adjusted) average US domestic passenger yield index, 2019 = 1.000.
//    Nominal reference fare level = YIELD[year] * CPI[year]. Structural trend only (deregulation,
//    low-cost carriers, internet price transparency); shock-driven fare dips come from EVENTS.
// ---------------------------------------------------------------------------------------------
export const YIELD = {
  1981: 2.15, 1982: 2.04, 1983: 1.98, 1984: 1.99, 1985: 1.90,
  1986: 1.78, 1987: 1.76, 1988: 1.79, 1989: 1.78, 1990: 1.70,
  1991: 1.66, 1992: 1.59, 1993: 1.61, 1994: 1.54, 1995: 1.52,
  1996: 1.49, 1997: 1.47, 1998: 1.44, 1999: 1.39, 2000: 1.35,
  2001: 1.28, 2002: 1.20, 2003: 1.16, 2004: 1.10, 2005: 1.08,
  2006: 1.09, 2007: 1.08, 2008: 1.08, 2009: 1.04, 2010: 1.05,
  2011: 1.07, 2012: 1.08, 2013: 1.09, 2014: 1.09, 2015: 1.05,
  2016: 1.01, 2017: 1.00, 2018: 0.99, 2019: 1.00, 2020: 0.99,
  2021: 0.98, 2022: 1.01, 2023: 1.02, 2024: 0.99, 2025: 0.98,
  2026: 0.98, 2027: 0.975, 2028: 0.97, 2029: 0.965, 2030: 0.96,
  2031: 0.955,
};

// ---------------------------------------------------------------------------------------------
// 7. WAGE - REAL airline labour cost index (industry-average compensation per employee in
//    constant dollars), 2019 = 1.000. Nominal wage level = WAGE[year] * CPI[year].
//    Rich regulated-era contracts -> B-scales (1983-86) -> late-90s catch-up -> bankruptcy-era
//    concessions (trough 2006-08) -> rebuild -> 2023-24 pilot-shortage contracts.
// ---------------------------------------------------------------------------------------------
export const WAGE = {
  1981: 1.05, 1982: 1.04, 1983: 1.02, 1984: 0.99, 1985: 0.97,
  1986: 0.95, 1987: 0.94, 1988: 0.94, 1989: 0.94, 1990: 0.94,
  1991: 0.94, 1992: 0.95, 1993: 0.94, 1994: 0.93, 1995: 0.93,
  1996: 0.93, 1997: 0.94, 1998: 0.96, 1999: 0.98, 2000: 1.00,
  2001: 1.03, 2002: 1.03, 2003: 0.97, 2004: 0.92, 2005: 0.87,
  2006: 0.85, 2007: 0.85, 2008: 0.85, 2009: 0.87, 2010: 0.88,
  2011: 0.89, 2012: 0.90, 2013: 0.91, 2014: 0.92, 2015: 0.95,
  2016: 0.98, 2017: 0.99, 2018: 1.00, 2019: 1.00, 2020: 0.99,
  2021: 0.97, 2022: 0.97, 2023: 1.06, 2024: 1.12, 2025: 1.13,
  2026: 1.14, 2027: 1.145, 2028: 1.15, 2029: 1.155, 2030: 1.16,
  2031: 1.165,
};

// ---------------------------------------------------------------------------------------------
// 8. COMMISSION - distribution cost (travel-agent commissions + CRS/GDS booking fees + credit
//    card merchant fees) as a FRACTION of passenger revenue.
//    10 % base commission + overrides peaks 1992-93; $50 cap Feb 1995; 8 % in 1997; 5 % in 1999;
//    zero base commission March 2002; ~3 % (GDS + card fees) thereafter.
// ---------------------------------------------------------------------------------------------
export const COMMISSION = {
  1981: 0.090, 1982: 0.095, 1983: 0.100, 1984: 0.105, 1985: 0.108,
  1986: 0.112, 1987: 0.115, 1988: 0.118, 1989: 0.120, 1990: 0.122,
  1991: 0.123, 1992: 0.125, 1993: 0.125, 1994: 0.122, 1995: 0.100,
  1996: 0.097, 1997: 0.092, 1998: 0.082, 1999: 0.070, 2000: 0.060,
  2001: 0.050, 2002: 0.040, 2003: 0.036, 2004: 0.034, 2005: 0.033,
  2006: 0.032, 2007: 0.031, 2008: 0.031, 2009: 0.030, 2010: 0.030,
  2011: 0.030, 2012: 0.030, 2013: 0.030, 2014: 0.030, 2015: 0.030,
  2016: 0.030, 2017: 0.030, 2018: 0.030, 2019: 0.030, 2020: 0.030,
  2021: 0.030, 2022: 0.030, 2023: 0.030, 2024: 0.030, 2025: 0.030,
  2026: 0.030, 2027: 0.030, 2028: 0.030, 2029: 0.030, 2030: 0.030,
  2031: 0.030,
};

// ---------------------------------------------------------------------------------------------
// 9. PILOT_SHORTAGE - periods (inclusive years) when pilots were hard to hire.
//    severity 0..1 (0 = normal market, 1 = cannot staff growth at any sane price).
// ---------------------------------------------------------------------------------------------
export const PILOT_SHORTAGE = [
  { from: 1988, to: 1990, severity: 0.4 }, // late-80s expansion, Vietnam-era military supply dries up
  { from: 1998, to: 2000, severity: 0.3 }, // dot-com boom hiring wave, regional-jet explosion
  { from: 2016, to: 2019, severity: 0.5 }, // 1,500-hour rule + age-65 retirements hit the regionals
  { from: 2022, to: 2024, severity: 0.9 }, // post-COVID early retirements; record contracts
];

// ---------------------------------------------------------------------------------------------
// 10. EVENTS - scripted macro shocks, regulatory changes, technology and local events.
//
//   { id, title, start: "YYYY-MM", months,
//     scope: "ALL" | { regions: [...] } | { airports: [IATA...] } | { countries: [ISO2...] },
//     demandBiz, demandLeis,          // multipliers at the PEAK (first month); 1.0 = no effect.
//                                     // The game ramps linearly back to 1.0 across `months`.
//     costMult?: { fuel?: mult, security?: perPaxDollars2020, insurance?: mult },
//     capacityCap?: fraction,         // max share of normal departures at the affected airports
//     groundTypes?: [aircraftId...],  // aircraft types grounded for the event's duration
//     text, kind: "shock" | "regulation" | "tech" | "local" | "info" }
//
//   Design notes
//   * Overlapping events are meant to STACK MULTIPLICATIVELY (e.g. the 1991 Gulf War event sits
//     on top of the 1990-92 recession event); peak values were chosen with that in mind.
//   * Because the effect ramps linearly from the first month, a plateau is modelled as
//     consecutive 1-month events (see COVID April / May / June 2020).
//   * kind "info" events never carry an effect (all multipliers 1.0) - they are news only.
//     Fuel-price news is "info": the price moves themselves live in FUEL / FUEL_MONTHLY_SPIKES.
//   * No scripted shocks after 2025; 2026-2031 only has the scheduled sporting events.
// ---------------------------------------------------------------------------------------------
export const EVENTS = [
  // ---- 1980s ----------------------------------------------------------------------------------
  {
    id: 'patco-strike-1981', title: 'Air traffic controllers strike',
    start: '1981-08', months: 24,
    scope: { airports: ['ATL', 'ORD', 'LAX', 'DFW', 'JFK', 'LGA', 'EWR', 'DEN', 'SFO', 'MIA', 'BOS', 'DCA', 'STL', 'PIT', 'DTW', 'MSP', 'IAH', 'PHL', 'CLE', 'LAS', 'SEA', 'MCI'] },
    demandBiz: 1.0, demandLeis: 1.0, capacityCap: 0.78,
    text: 'President Reagan fires 11,345 striking PATCO controllers. The FAA caps departures at the 22 busiest US airports at about 78% of normal while it trains replacements; restrictions ease over two years.',
    kind: 'regulation',
  },
  {
    id: 'recession-1981', title: 'Volcker recession',
    start: '1981-09', months: 24, scope: 'ALL',
    demandBiz: 0.91, demandLeis: 0.93,
    text: 'Record interest rates tip North America into its deepest post-war recession. Business travel falls about 9% and leisure about 7%, recovering through 1983.',
    kind: 'shock',
  },
  {
    id: 'worlds-fair-knoxville-1982', title: "Knoxville World's Fair",
    start: '1982-05', months: 6, scope: { airports: ['TYS'] },
    demandBiz: 1.0, demandLeis: 1.6,
    text: "The 1982 World's Fair draws 11 million visitors to Knoxville. Leisure demand at TYS runs up to 60% above normal through October.",
    kind: 'local',
  },
  {
    id: 'fare-freedom-1983', title: 'Domestic fares fully deregulated',
    start: '1983-01', months: 1, scope: { regions: ['US'] },
    demandBiz: 1.0, demandLeis: 1.0,
    text: 'The Civil Aeronautics Board loses its last authority over US domestic fares. Airlines may now price every market as they see fit.',
    kind: 'info',
  },
  {
    id: 'worlds-fair-new-orleans-1984', title: "New Orleans World's Fair",
    start: '1984-05', months: 6, scope: { airports: ['MSY'] },
    demandBiz: 1.0, demandLeis: 1.25,
    text: 'The Louisiana World Exposition opens on the Mississippi riverfront. Leisure demand at MSY is up to 25% above normal until November.',
    kind: 'local',
  },
  {
    id: 'olympics-los-angeles-1984', title: 'Los Angeles Summer Olympics',
    start: '1984-07', months: 2, scope: { airports: [...LA_AREA] },
    demandBiz: 1.0, demandLeis: 1.15,
    text: 'The Games of the XXIII Olympiad come to Los Angeles. Leisure demand at the LA-basin airports rises about 15% in July and August.',
    kind: 'local',
  },
  {
    id: 'fuel-collapse-1986', title: 'Oil price collapse',
    start: '1986-02', months: 1, scope: 'ALL',
    demandBiz: 1.0, demandLeis: 1.0,
    text: 'Saudi Arabia opens the taps and crude falls below $12 a barrel. Jet fuel drops by a third - a windfall for every airline.',
    kind: 'info',
  },
  {
    id: 'terror-chernobyl-1986', title: 'Terrorism fears empty transatlantic flights',
    start: '1986-04', months: 7, scope: { regions: ['EUR', 'MEA'] },
    demandBiz: 0.92, demandLeis: 0.78,
    text: 'After the TWA 847 hijacking, the Rome and Vienna airport attacks, the US raid on Libya and the Chernobyl accident, Americans cancel European holidays en masse. Leisure demand to Europe and the Middle East is down about 22% this summer; business travel about 8%.',
    kind: 'shock',
  },
  {
    id: 'expo-86-vancouver', title: 'Expo 86 in Vancouver',
    start: '1986-05', months: 6, scope: { airports: ['YVR'] },
    demandBiz: 1.0, demandLeis: 1.5,
    text: "The World Exposition on Transportation and Communication brings 22 million visits to Vancouver. Leisure demand at YVR runs up to 50% above normal until mid-October.",
    kind: 'local',
  },
  {
    id: 'stock-crash-1987', title: 'Black Monday',
    start: '1987-10', months: 6, scope: 'ALL',
    demandBiz: 0.96, demandLeis: 0.99,
    text: 'Stock markets lose more than a fifth of their value in a single day. Corporate travel budgets are trimmed: business demand dips about 4% for a few months.',
    kind: 'shock',
  },
  {
    id: 'canada-deregulation-1988', title: 'Canada deregulates domestic air travel',
    start: '1988-01', months: 1, scope: { regions: ['CA'] },
    demandBiz: 1.0, demandLeis: 1.0,
    text: 'The National Transportation Act takes effect: Canadian carriers may enter any southern domestic route and set fares freely.',
    kind: 'regulation',
  },
  {
    id: 'olympics-calgary-1988', title: 'Calgary Winter Olympics',
    start: '1988-02', months: 1, scope: { airports: ['YYC'] },
    demandBiz: 1.0, demandLeis: 1.6,
    text: 'The XV Olympic Winter Games open in Calgary. Leisure demand at YYC is about 60% above normal in February.',
    kind: 'local',
  },
  {
    id: 'lockerbie-1988', title: 'Pan Am 103 bombed over Lockerbie',
    start: '1988-12', months: 4, scope: { regions: ['EUR'] },
    demandBiz: 0.97, demandLeis: 0.93,
    text: 'A bomb destroys a transatlantic 747 over Scotland. Leisure demand to Europe is down about 7% through the winter and security procedures tighten.',
    kind: 'shock',
  },
  {
    id: 'hurricane-hugo-1989', title: 'Hurricane Hugo',
    start: '1989-09', months: 4, scope: { airports: ['SJU', 'STT', 'CHS'] },
    demandBiz: 0.85, demandLeis: 0.6,
    text: 'Hugo devastates the Virgin Islands, Puerto Rico and Charleston. Leisure demand at SJU, STT and CHS falls about 40%, recovering over the winter.',
    kind: 'local',
  },
  {
    id: 'loma-prieta-1989', title: 'Loma Prieta earthquake',
    start: '1989-10', months: 2, scope: { airports: ['SFO', 'OAK', 'SJC'] },
    demandBiz: 0.9, demandLeis: 0.82,
    text: 'A magnitude 6.9 earthquake strikes the San Francisco Bay Area. Visitor demand at SFO, OAK and SJC is down 10-18% for two months.',
    kind: 'local',
  },

  // ---- 1990s ----------------------------------------------------------------------------------
  {
    id: 'recession-1990', title: 'Kuwait invasion and recession',
    start: '1990-08', months: 30, scope: 'ALL',
    demandBiz: 0.9, demandLeis: 0.92,
    text: 'Iraq invades Kuwait, fuel prices double and North America slides into recession. Demand falls 8-10% and takes more than two years to recover; watch the fuel bill this autumn.',
    kind: 'shock',
  },
  {
    id: 'gulf-war-1991', title: 'Gulf War: travellers stay home',
    start: '1991-01', months: 6, scope: { regions: ['EUR', 'MEA'] },
    demandBiz: 0.82, demandLeis: 0.78,
    costMult: { insurance: 1.3 },
    text: 'Operation Desert Storm begins and fear of terrorism empties international flights. Demand to Europe and the Middle East drops a further 18-22% on top of the recession, and war-risk insurance premiums jump.',
    kind: 'shock',
  },
  {
    id: 'gulf-war-1991-other', title: 'Gulf War: international travel slump',
    start: '1991-01', months: 6, scope: { regions: ['ASIA', 'OCE', 'MEX', 'CARIB', 'CAM', 'SAM'] },
    demandBiz: 0.92, demandLeis: 0.9,
    text: 'Corporate travel bans and nervous holidaymakers cut other international demand by 8-10% for the duration of the war and its aftermath.',
    kind: 'shock',
  },
  {
    id: 'olympics-barcelona-1992', title: 'Barcelona Summer Olympics',
    start: '1992-07', months: 2, scope: { airports: ['BCN'] },
    demandBiz: 1.0, demandLeis: 1.2,
    text: 'The Games of the XXV Olympiad open in Barcelona. Leisure demand to BCN is up about 20% this summer.',
    kind: 'local',
  },
  {
    id: 'hurricane-andrew-1992', title: 'Hurricane Andrew',
    start: '1992-08', months: 3, scope: { airports: ['MIA'] },
    demandBiz: 0.95, demandLeis: 0.85,
    text: 'Category 5 Andrew flattens the southern suburbs of Miami. Leisure demand at MIA is down about 15% while South Florida rebuilds.',
    kind: 'local',
  },
  {
    id: 'northridge-1994', title: 'Northridge earthquake',
    start: '1994-01', months: 2, scope: { airports: ['LAX', 'BUR'] },
    demandBiz: 0.96, demandLeis: 0.92,
    text: 'A magnitude 6.7 earthquake collapses freeways across Los Angeles. Demand at LAX and BUR dips 4-8% for a couple of months.',
    kind: 'local',
  },
  {
    id: 'world-cup-1994', title: 'FIFA World Cup USA',
    start: '1994-06', months: 2,
    scope: { airports: ['LAX', 'SFO', 'DTW', 'ORD', 'BOS', 'EWR', 'JFK', 'MCO', 'DFW', 'DCA'] },
    demandBiz: 1.0, demandLeis: 1.06,
    text: 'The World Cup is played in nine US cities. Leisure demand at the host-city airports is up about 6% in June and July.',
    kind: 'local',
  },
  {
    id: 'peso-crisis-1994', title: 'Mexican peso crisis',
    start: '1994-12', months: 18, scope: { regions: ['MEX'] },
    demandBiz: 0.82, demandLeis: 0.9,
    text: 'The peso loses half its value and Mexico plunges into recession. Business demand to Mexico falls about 18% and leisure about 10% (cheap resorts soften the blow), recovering over 18 months.',
    kind: 'shock',
  },
  {
    id: 'transborder-open-skies-1995', title: 'US-Canada Open Skies',
    start: '1995-02', months: 1, scope: { regions: ['US', 'CA'] },
    demandBiz: 1.0, demandLeis: 1.0,
    text: 'Washington and Ottawa sign an Open Skies accord: carriers of both countries may now fly any transborder route without route authority (Toronto, Montreal and Vancouver phase in for US carriers).',
    kind: 'regulation',
  },
  {
    id: 'olympics-atlanta-1996', title: 'Atlanta Summer Olympics',
    start: '1996-07', months: 2, scope: { airports: ['ATL'] },
    demandBiz: 1.0, demandLeis: 1.25,
    text: 'The Centennial Olympic Games come to Atlanta. Leisure demand at ATL is up about 25% in July and early August.',
    kind: 'local',
  },
  {
    id: 'asian-crisis-1997', title: 'Asian financial crisis',
    start: '1997-10', months: 18, scope: { regions: ['ASIA'] },
    demandBiz: 0.85, demandLeis: 0.83,
    text: 'Currencies collapse from Bangkok to Seoul and Asian outbound travel dries up. Transpacific demand is down about 15%, recovering over a year and a half.',
    kind: 'shock',
  },
  {
    id: 'stage3-deadline-2000', title: 'Stage 3 noise deadline',
    start: '2000-01', months: 1, scope: { regions: ['US'] },
    demandBiz: 1.0, demandLeis: 1.0,
    text: 'From 1 January 2000 only Stage 3 jets may operate in the United States (Canada follows in April 2002). Unhushkitted 727s, 737-200s and DC-9s are grounded and worth scrap value.',
    kind: 'regulation',
  },

  // ---- 2000s ----------------------------------------------------------------------------------
  {
    id: 'dotcom-boom-2000', title: 'Dot-com boom',
    start: '2000-01', months: 14, scope: 'ALL',
    demandBiz: 1.05, demandLeis: 1.01,
    text: 'Venture capital is flowing and expense accounts are generous. Business travel runs about 5% above trend - while it lasts.',
    kind: 'shock',
  },
  {
    id: 'olympics-sydney-2000', title: 'Sydney Summer Olympics',
    start: '2000-09', months: 1, scope: { airports: ['SYD'] },
    demandBiz: 1.0, demandLeis: 1.2,
    text: 'The Games of the XXVII Olympiad open in Sydney. Leisure demand to SYD is up about 20% in September.',
    kind: 'local',
  },
  {
    id: 'recession-2001', title: 'Dot-com bust',
    start: '2001-03', months: 24, scope: 'ALL',
    demandBiz: 0.92, demandLeis: 0.98,
    text: 'The technology bubble bursts and companies slash travel budgets. Business demand is down about 8% and full-fare passengers start hunting for discounts.',
    kind: 'shock',
  },
  {
    id: 'sept11-closure-2001', title: 'September 11 attacks: airspace closed',
    start: '2001-09', months: 1, scope: 'ALL',
    demandBiz: 0.55, demandLeis: 0.55,
    text: 'Four airliners are hijacked and North American airspace is closed for three days. With the shutdown and the empty flights that follow, traffic for the month is barely half of normal.',
    kind: 'shock',
  },
  {
    id: 'sept11-aftermath-2001', title: 'After September 11',
    start: '2001-10', months: 30, scope: 'ALL',
    demandBiz: 0.7, demandLeis: 0.75,
    costMult: { security: 4.0, insurance: 2.5 },
    text: 'Fear of flying and the new "hassle factor" cut business demand by 30% and leisure by 25%; recovery will take until 2004. New security rules cost about $4 per passenger (2020 dollars) and insurance premiums more than double.',
    kind: 'shock',
  },
  {
    id: 'dca-restrictions-2001', title: 'Washington National restricted',
    start: '2001-10', months: 7, scope: { airports: ['DCA'] },
    demandBiz: 1.0, demandLeis: 1.0, capacityCap: 0.55,
    text: 'Reagan National, closed for three weeks after the attacks, reopens in phases under special security rules. Departures are limited to about 55% of normal, returning to full schedules by April 2002.',
    kind: 'regulation',
  },
  {
    id: 'olympics-salt-lake-2002', title: 'Salt Lake City Winter Olympics',
    start: '2002-02', months: 1, scope: { airports: ['SLC'] },
    demandBiz: 1.0, demandLeis: 1.5,
    text: 'The XIX Olympic Winter Games open in Salt Lake City. Leisure demand at SLC is about 50% above normal in February.',
    kind: 'local',
  },
  {
    id: 'iraq-war-2003', title: 'Iraq War',
    start: '2003-03', months: 4, scope: { regions: [...INTL] },
    demandBiz: 0.9, demandLeis: 0.9,
    text: 'The US-led invasion of Iraq begins. International bookings fall about 10% for the spring as travellers wait out the war.',
    kind: 'shock',
  },
  {
    id: 'sars-asia-2003', title: 'SARS outbreak',
    start: '2003-04', months: 5, scope: { regions: ['ASIA'] },
    demandBiz: 0.55, demandLeis: 0.55,
    text: 'A deadly new respiratory virus spreads from southern China through Hong Kong and beyond. Transpacific demand collapses by 45%, recovering by late summer once the WHO lifts its advisories.',
    kind: 'shock',
  },
  {
    id: 'sars-toronto-2003', title: 'SARS in Toronto',
    start: '2003-04', months: 4, scope: { airports: ['YYZ'] },
    demandBiz: 0.85, demandLeis: 0.85,
    text: 'The WHO briefly advises against non-essential travel to Toronto after a SARS cluster. Demand at YYZ is down about 15%, recovering over the summer.',
    kind: 'local',
  },
  {
    id: 'florida-hurricanes-2004', title: 'Four hurricanes hit Florida',
    start: '2004-09', months: 2, scope: { airports: ['MCO', 'TPA', 'FLL', 'PBI', 'MIA', 'RSW'] },
    demandBiz: 0.95, demandLeis: 0.85,
    text: 'Charley, Frances, Ivan and Jeanne strike Florida within six weeks. Leisure demand at Florida airports is down about 15% this autumn.',
    kind: 'local',
  },
  {
    id: 'hurricane-katrina-2005', title: 'Hurricane Katrina',
    start: '2005-09', months: 18, scope: { airports: ['MSY'] },
    demandBiz: 0.4, demandLeis: 0.4,
    text: 'The levees fail and New Orleans floods. Demand at MSY falls about 60% and the city will take well over a year to come back.',
    kind: 'local',
  },
  {
    id: 'hurricane-wilma-2005', title: 'Hurricane Wilma',
    start: '2005-10', months: 5, scope: { airports: ['CUN'] },
    demandBiz: 0.8, demandLeis: 0.5,
    text: 'Wilma sits over the Yucatan for two days and wrecks the Cancun hotel zone. Leisure demand at CUN is halved until the resorts reopen in the spring.',
    kind: 'local',
  },
  {
    id: 'liquid-bomb-plot-2006', title: 'Transatlantic liquid-bomb plot',
    start: '2006-08', months: 2, scope: { regions: ['EUR'] },
    demandBiz: 0.96, demandLeis: 0.95,
    text: 'British police foil a plot to bomb airliners bound for North America; liquids are banned from cabin bags overnight. Transatlantic demand dips about 5% amid the chaos.',
    kind: 'shock',
  },
  {
    id: 'us-eu-open-skies-2008', title: 'US-EU Open Skies takes effect',
    start: '2008-03', months: 1, scope: { regions: ['EUR'] },
    demandBiz: 1.0, demandLeis: 1.0,
    text: 'Bermuda II is dead: any US or EU airline may fly between any US and EU city, including London Heathrow - if it can find the slots.',
    kind: 'regulation',
  },
  {
    id: 'fuel-spike-2008', title: 'Oil at $147 a barrel',
    start: '2008-06', months: 1, scope: 'ALL',
    demandBiz: 1.0, demandLeis: 1.0,
    text: 'Jet fuel passes $4 a gallon and now costs more than labour. Airlines park older jets, cut capacity and start charging for checked bags.',
    kind: 'info',
  },
  {
    id: 'olympics-beijing-2008', title: 'Beijing Summer Olympics',
    start: '2008-08', months: 1, scope: { airports: ['PEK'] },
    demandBiz: 1.0, demandLeis: 1.15,
    text: 'The Games of the XXIX Olympiad open in Beijing. Leisure demand to PEK is up about 15% in August.',
    kind: 'local',
  },
  {
    id: 'financial-crisis-2008', title: 'Global financial crisis',
    start: '2008-10', months: 30, scope: 'ALL',
    demandBiz: 0.82, demandLeis: 0.91,
    text: 'Lehman Brothers fails and credit markets freeze. Business travel drops 18% - premium cabins fly empty - and leisure 9%; recovery will take until 2011.',
    kind: 'shock',
  },
  {
    id: 'h1n1-mexico-2009', title: 'Swine flu outbreak in Mexico',
    start: '2009-05', months: 4, scope: { regions: ['MEX'] },
    demandBiz: 0.7, demandLeis: 0.55,
    text: 'A new H1N1 influenza strain emerges in Mexico and governments advise against travel. Leisure demand to Mexico falls 45% and business 30%, recovering by the autumn.',
    kind: 'shock',
  },

  // ---- 2010s ----------------------------------------------------------------------------------
  {
    id: 'olympics-vancouver-2010', title: 'Vancouver Winter Olympics',
    start: '2010-02', months: 1, scope: { airports: ['YVR'] },
    demandBiz: 1.0, demandLeis: 1.4,
    text: 'The XXI Olympic Winter Games open in Vancouver. Leisure demand at YVR is about 40% above normal in February.',
    kind: 'local',
  },
  {
    id: 'ash-cloud-2010', title: 'Icelandic ash cloud',
    start: '2010-04', months: 1, scope: { regions: ['EUR'] },
    demandBiz: 0.75, demandLeis: 0.75,
    text: 'Ash from Eyjafjallajokull closes most European airspace for six days and 100,000 flights are cancelled. Transatlantic traffic for April is down about 25%.',
    kind: 'shock',
  },
  {
    id: 'arab-spring-egypt-2011', title: 'Egyptian revolution',
    start: '2011-02', months: 18, scope: { countries: ['EG'] },
    demandBiz: 0.7, demandLeis: 0.45,
    text: 'Protests topple the Egyptian government and tourists stay away. Leisure demand to Egypt falls 55% and business 30%, with a slow recovery.',
    kind: 'shock',
  },
  {
    id: 'japan-earthquake-2011', title: 'Tohoku earthquake and tsunami',
    start: '2011-03', months: 6, scope: { airports: ['NRT', 'HND'] },
    demandBiz: 0.75, demandLeis: 0.65,
    text: 'A magnitude 9.0 earthquake, tsunami and the Fukushima nuclear accident hit Japan. Demand to Tokyo is down about 30%, recovering over six months.',
    kind: 'shock',
  },
  {
    id: 'olympics-london-2012', title: 'London Summer Olympics',
    start: '2012-07', months: 1, scope: { airports: ['LHR', 'LGW'] },
    demandBiz: 1.0, demandLeis: 1.05,
    text: 'The Games of the XXX Olympiad open in London. Olympic visitors displace regular tourists, so leisure demand to LHR and LGW rises only about 5%.',
    kind: 'local',
  },
  {
    id: 'hurricane-sandy-2012', title: 'Superstorm Sandy',
    start: '2012-10', months: 1, scope: { airports: ['JFK', 'LGA', 'EWR'] },
    demandBiz: 0.82, demandLeis: 0.82,
    text: 'Sandy floods LaGuardia and shuts the New York airports for days; 20,000 flights are cancelled. Traffic at JFK, LGA and EWR is down about 18% for the month.',
    kind: 'local',
  },
  {
    id: 'wright-repeal-2014', title: 'Wright Amendment expires',
    start: '2014-10', months: 1, scope: { airports: ['DAL'] },
    demandBiz: 1.0, demandLeis: 1.0,
    text: 'After 35 years, nonstop flights from Dallas Love Field may go anywhere in the United States. The airport remains capped at 20 gates.',
    kind: 'regulation',
  },
  {
    id: 'fuel-collapse-2014', title: 'Oil price collapse',
    start: '2014-12', months: 1, scope: 'ALL',
    demandBiz: 1.0, demandLeis: 1.0,
    text: 'Shale output and an OPEC price war halve the price of crude in six months. Unhedged airlines head for record profits; those who hedged at $100 are not amused.',
    kind: 'info',
  },
  {
    id: 'europe-attacks-2015', title: 'Paris and Brussels attacks',
    start: '2015-11', months: 8, scope: { regions: ['EUR'] },
    demandBiz: 0.97, demandLeis: 0.92,
    text: 'Terrorist attacks in Paris, then at Brussels Airport in March, unsettle travellers. Leisure demand to Europe is down about 8% into the summer of 2016.',
    kind: 'shock',
  },
  {
    id: 'zika-2016', title: 'Zika virus warnings',
    start: '2016-02', months: 9, scope: { regions: ['CARIB', 'CAM', 'SAM'] },
    demandBiz: 1.0, demandLeis: 0.94,
    text: 'Health authorities warn pregnant travellers away from Zika-affected areas. Leisure demand to the Caribbean and Latin America is down about 6% this year.',
    kind: 'shock',
  },
  {
    id: 'olympics-rio-2016', title: 'Rio de Janeiro Summer Olympics',
    start: '2016-08', months: 1, scope: { airports: ['GIG'] },
    demandBiz: 1.0, demandLeis: 1.2,
    text: 'The Games of the XXXI Olympiad open in Rio. Leisure demand to GIG is up about 20% in August.',
    kind: 'local',
  },
  {
    id: 'us-mexico-bilateral-2016', title: 'US-Mexico air agreement liberalised',
    start: '2016-08', months: 1, scope: { regions: ['MEX'] },
    demandBiz: 1.0, demandLeis: 1.0,
    text: 'A new bilateral removes the limit on the number of airlines per US-Mexico city pair. Any carrier may now fly any transborder route (Mexico City slots permitting).',
    kind: 'regulation',
  },
  {
    id: 'hurricane-harvey-2017', title: 'Hurricane Harvey',
    start: '2017-08', months: 1, scope: { airports: ['IAH', 'HOU'] },
    demandBiz: 0.75, demandLeis: 0.75,
    text: 'Harvey drops more than a metre of rain on Houston and both airports close for days. Traffic at IAH and HOU is down about 25% for the month.',
    kind: 'local',
  },
  {
    id: 'hurricanes-irma-maria-2017', title: 'Hurricanes Irma and Maria',
    start: '2017-09', months: 9, scope: { airports: ['SJU', 'STT', 'SXM'] },
    demandBiz: 0.7, demandLeis: 0.5,
    text: 'Two Category 5 hurricanes in two weeks wreck Sint Maarten, the Virgin Islands and Puerto Rico. Leisure demand at SJU, STT and SXM is halved while hotels and power are restored.',
    kind: 'local',
  },
  {
    id: 'max-grounding-2019', title: 'Boeing 737 MAX grounded',
    start: '2019-03', months: 20, scope: 'ALL',
    demandBiz: 1.0, demandLeis: 1.0,
    groundTypes: ['B38M', 'B39M'],
    text: 'After two fatal crashes regulators worldwide ground the 737 MAX. Every MAX 8 and MAX 9 is parked and deliveries are frozen until the type is recertified in late 2020.',
    kind: 'tech',
  },
  {
    id: 'hong-kong-protests-2019', title: 'Hong Kong protests',
    start: '2019-08', months: 6, scope: { airports: ['HKG'] },
    demandBiz: 0.88, demandLeis: 0.75,
    text: 'Months of street protests, including an occupation of the airport terminal, deter visitors. Leisure demand to HKG is down about 25% and business 12%.',
    kind: 'local',
  },

  // ---- 2020s: COVID-19 ------------------------------------------------------------------------
  {
    id: 'covid-asia-2020-02', title: 'Coronavirus: flights to China suspended',
    start: '2020-02', months: 1, scope: { regions: ['ASIA'] },
    demandBiz: 0.45, demandLeis: 0.45,
    text: 'A novel coronavirus spreads from Wuhan; North American carriers suspend China and Hong Kong flights and transpacific bookings collapse by more than half.',
    kind: 'shock',
  },
  {
    id: 'covid-2020-03', title: 'COVID-19 declared a pandemic',
    start: '2020-03', months: 1, scope: 'ALL',
    demandBiz: 0.5, demandLeis: 0.5,
    text: 'The WHO declares a pandemic, borders close and offices empty. Traffic falls off a cliff in the second half of the month: March demand is half of normal.',
    kind: 'shock',
  },
  {
    id: 'covid-lockdown-dom-2020-04', title: 'COVID-19 lockdown',
    start: '2020-04', months: 1, scope: { regions: [...DOMESTIC] },
    demandBiz: 0.05, demandLeis: 0.06,
    text: 'Stay-at-home orders cover most of North America. Domestic demand is down about 95% - airports are deserted and thousands of aircraft are parked.',
    kind: 'shock',
  },
  {
    id: 'covid-lockdown-intl-2020-04', title: 'COVID-19: borders closed',
    start: '2020-04', months: 1, scope: { regions: [...INTL] },
    demandBiz: 0.03, demandLeis: 0.03,
    text: 'Entry bans and quarantines shut down international travel. Demand is down about 97%; only repatriation and essential travel remain.',
    kind: 'shock',
  },
  {
    id: 'covid-lockdown-dom-2020-05', title: 'COVID-19 lockdown continues',
    start: '2020-05', months: 1, scope: { regions: [...DOMESTIC] },
    demandBiz: 0.08, demandLeis: 0.12,
    text: 'Lockdowns continue. Domestic demand is still about 90% below normal.',
    kind: 'shock',
  },
  {
    id: 'covid-lockdown-intl-2020-05', title: 'COVID-19: borders stay closed',
    start: '2020-05', months: 1, scope: { regions: [...INTL] },
    demandBiz: 0.04, demandLeis: 0.04,
    text: 'Borders remain closed. International demand is about 96% below normal.',
    kind: 'shock',
  },
  {
    id: 'covid-lockdown-dom-2020-06', title: 'COVID-19: first reopenings',
    start: '2020-06', months: 1, scope: { regions: [...DOMESTIC] },
    demandBiz: 0.12, demandLeis: 0.2,
    text: 'Some regions begin to reopen. Domestic leisure demand creeps back to a fifth of normal; business travel remains almost non-existent.',
    kind: 'shock',
  },
  {
    id: 'covid-lockdown-intl-2020-06', title: 'COVID-19: international travel frozen',
    start: '2020-06', months: 1, scope: { regions: [...INTL] },
    demandBiz: 0.05, demandLeis: 0.06,
    text: 'Quarantine rules keep international travel frozen at about 5% of normal.',
    kind: 'shock',
  },
  {
    id: 'covid-recovery-us-biz', title: 'COVID-19: business travel on video call',
    start: '2020-07', months: 30, scope: { regions: ['US'] },
    demandBiz: 0.3, demandLeis: 1.0,
    text: 'Offices stay closed and meetings move online. US business demand starts at 30% of normal and will need until the end of 2022 to come back.',
    kind: 'shock',
  },
  {
    id: 'covid-recovery-us-leis', title: 'COVID-19: leisure travellers return first',
    start: '2020-07', months: 20, scope: { regions: ['US'] },
    demandBiz: 1.0, demandLeis: 0.45,
    text: 'Domestic leisure demand restarts at 45% of normal - beaches, mountains and visiting family - and recovers much faster than business travel, reaching normal by early 2022.',
    kind: 'shock',
  },
  {
    id: 'covid-recovery-ca', title: 'COVID-19: Canada keeps restrictions',
    start: '2020-07', months: 28, scope: { regions: ['CA'] },
    demandBiz: 0.12, demandLeis: 0.2,
    text: 'A closed land border, mandatory hotel quarantine and interprovincial travel limits hold Canadian demand at a fifth of normal or less; recovery is slower than in the US and runs into late 2022.',
    kind: 'shock',
  },
  {
    id: 'covid-recovery-sun', title: 'COVID-19: sun destinations reopen',
    start: '2020-07', months: 18, scope: { regions: ['MEX', 'CARIB', 'CAM'] },
    demandBiz: 0.2, demandLeis: 0.35,
    text: 'Mexico and much of the Caribbean reopen to tourists early. Leisure demand restarts at 35% of normal and is back by the end of 2021.',
    kind: 'shock',
  },
  {
    id: 'covid-recovery-longhaul', title: 'COVID-19: long-haul borders closed',
    start: '2020-07', months: 32, scope: { regions: ['EUR', 'SAM', 'MEA'] },
    demandBiz: 0.1, demandLeis: 0.14,
    text: 'Entry bans and testing rules keep transatlantic and other long-haul demand near 10-15% of normal. Recovery is slow until borders reopen in late 2021 and is complete in early 2023.',
    kind: 'shock',
  },
  {
    id: 'covid-recovery-asia', title: 'COVID-19: Asia-Pacific sealed off',
    start: '2020-07', months: 36, scope: { regions: ['ASIA', 'OCE'] },
    demandBiz: 0.05, demandLeis: 0.04,
    text: 'Asia and Oceania keep the strictest border controls in the world. Transpacific demand restarts from almost nothing and is the last to recover, not until mid-2023.',
    kind: 'shock',
  },
  {
    id: 'covid-china-2020', title: 'China: zero-COVID and flight caps',
    start: '2020-07', months: 60, scope: { countries: ['CN'] },
    demandBiz: 0.25, demandLeis: 0.2,
    text: 'China limits each foreign airline to a handful of weekly flights and, after reopening in 2023, bilateral caps and weak demand keep the market far below 2019 for years (stacks on the Asia-Pacific event).',
    kind: 'shock',
  },
  {
    id: 'us-border-reopening-2021', title: 'United States reopens to vaccinated visitors',
    start: '2021-11', months: 1, scope: { regions: [...INTL] },
    demandBiz: 1.0, demandLeis: 1.0,
    text: 'After 20 months the US lifts its entry bans for vaccinated travellers from Europe, Brazil, India, China and elsewhere. International bookings surge.',
    kind: 'info',
  },
  {
    id: 'ukraine-fuel-2022', title: 'War in Ukraine: fuel spike',
    start: '2022-03', months: 1, scope: 'ALL',
    demandBiz: 1.0, demandLeis: 1.0,
    text: 'Russia invades Ukraine; Russian airspace closes to Western airlines and jet fuel heads for a record $4 a gallon by early summer. Routings to East and South Asia get longer.',
    kind: 'info',
  },
  {
    id: 'revenge-travel-2022', title: 'Revenge travel',
    start: '2022-06', months: 12, scope: 'ALL',
    demandBiz: 1.0, demandLeis: 1.08,
    text: 'Two years of pent-up wanderlust and savings are unleashed. Leisure demand runs about 8% above trend - if you can find the pilots to fly the schedule.',
    kind: 'shock',
  },
  {
    id: 'maui-wildfire-2023', title: 'Maui wildfires',
    start: '2023-08', months: 6, scope: { airports: ['OGG'] },
    demandBiz: 0.85, demandLeis: 0.6,
    text: 'Wildfire destroys the historic town of Lahaina and visitors are asked to stay away from West Maui. Leisure demand at OGG is down about 40%, recovering over the winter.',
    kind: 'local',
  },
  {
    id: 'olympics-paris-2024', title: 'Paris Summer Olympics',
    start: '2024-07', months: 2, scope: { airports: ['CDG'] },
    demandBiz: 1.0, demandLeis: 1.08,
    text: 'The Games of the XXXIII Olympiad open in Paris. Leisure demand to CDG is up about 8%, less than hoped as regular tourists avoid the crowds.',
    kind: 'local',
  },
  {
    id: 'transborder-slump-2025', title: 'Canadians shun US travel',
    start: '2025-03', months: 1, scope: { regions: ['CA'] },
    demandBiz: 1.0, demandLeis: 1.0,
    text: 'A trade dispute sours cross-border relations and Canadian leisure bookings to the United States fall sharply; Canadian carriers redeploy capacity to Europe, Mexico and the Caribbean.',
    kind: 'info',
  },
  {
    id: 'ewr-atc-2025', title: 'Newark air traffic control meltdown',
    start: '2025-05', months: 6, scope: { airports: ['EWR'] },
    demandBiz: 1.0, demandLeis: 1.0, capacityCap: 0.8,
    text: 'Radar outages, controller shortages and runway construction force the FAA to cap flights at Newark. Departures are limited to about 80% of normal into the autumn.',
    kind: 'regulation',
  },

  // ---- Scheduled future events (no scripted shocks after 2025) --------------------------------
  {
    id: 'world-cup-2026', title: 'FIFA World Cup 2026',
    start: '2026-06', months: 2,
    scope: { airports: ['EWR', 'JFK', 'LGA', 'LAX', 'DFW', 'IAH', 'ATL', 'MIA', 'SEA', 'SFO', 'BOS', 'PHL', 'MCI', 'YYZ', 'YVR', 'MEX', 'GDL', 'MTY'] },
    demandBiz: 1.0, demandLeis: 1.08,
    text: 'Forty-eight teams and 104 matches across sixteen host cities in the United States, Canada and Mexico. Leisure demand at host-city airports is up about 8% in June and July.',
    kind: 'local',
  },
  {
    id: 'olympics-los-angeles-2028', title: 'Los Angeles Summer Olympics',
    start: '2028-07', months: 2, scope: { airports: [...LA_AREA] },
    demandBiz: 1.0, demandLeis: 1.15,
    text: 'The Olympic Games return to Los Angeles for the third time. Leisure demand at the LA-basin airports rises about 15% in July and August.',
    kind: 'local',
  },
];

// ---------------------------------------------------------------------------------------------
// 11. OPEN_SKIES - ISO alpha-2 country -> first year in which US carriers may serve the country
//     freely (no route authority needed). Real US Open Skies years where one exists; a few
//     "effectively open" years where the old bilateral was liberal in practice. 9999 = never.
// ---------------------------------------------------------------------------------------------
export const OPEN_SKIES = {
  CA: 1995, // transborder Open Skies (see REGULATION.transborderOpen)
  // Europe
  NL: 1992, // the first Open Skies agreement
  BE: 1995, CH: 1995, AT: 1995, DK: 1995, SE: 1995, NO: 1995, FI: 1995, IS: 1995, CZ: 1995,
  DE: 1996,
  IT: 1998,
  PT: 2000, TR: 2000,
  PL: 2001, // bilateral Open Skies signed 2001 (predates the US-EU agreement)
  FR: 2002, // initialled late 2001, signed January 2002
  GB: 2008, IE: 2008, ES: 2008, GR: 2008, // US-EU agreement, 30 March 2008 (ends Bermuda II)
  RU: 9999, // restrictive bilateral; no service at all after February 2022
  // Middle East & Africa
  AE: 1999, QA: 2001, IL: 2010,
  NG: 2000, MA: 2001, ET: 2005, KE: 2008,
  EG: 9999, ZA: 9999,
  JO: 1996, GH: 2000,
  SA: 2011, // applied on comity and reciprocity from April 2011, signed 2013
  // Asia
  SG: 1997, TW: 1997, KR: 1998,
  TH: 2005, IN: 2005,
  JP: 2010, // Haneda remains slot-controlled (REGULATION.hndIntlFrom)
  CN: 9999, // frequencies capped by bilateral throughout
  HK: 9999, // liberal but never open; practical expansion from ~2005
  PH: 9999, // phased liberalisation, never formally open
  VN: 9999,
  // Oceania
  NZ: 1997, AU: 2008,
  CK: 2006, // Cook Islands, in force February 2006
  PF: 2002, // French Polynesia, via the US-France agreement
  FJ: 1986, // no Open Skies treaty; the 1979 bilateral is liberal in practice
  // Mexico
  MX: 2016, // 2016 bilateral removed carrier-per-route limits
  // Caribbean - leisure states treated as effectively open from 1986
  BS: 1986, JM: 1986, DO: 1986, AW: 1986, BB: 1986, SX: 1986, KY: 1986, BM: 1986, TC: 1986, LC: 1986,
  CW: 1997, // Netherlands Antilles Open Skies
  TT: 2010,
  AG: 1986, // leisure state as above
  HT: 1986, // no Open Skies treaty found for the period; the bilateral was liberal in practice
  CU: 9999, // US embargo: scheduled service only 2016-2019 under a capped MOU, then re-restricted
  // Central America
  PA: 1997, CR: 1997, GT: 1997, SV: 1997, HN: 1997,
  NI: 1997,
  BZ: 1997, // no formal treaty found; liberal in practice alongside its neighbours
  // South America
  CL: 1997, PE: 1998,
  EC: 2000, // liberal 1986 bilateral; formal Open Skies only in 2022 - 2000 used as practical date
  UY: 2004, CO: 2011,
  GY: 2013,
  BR: 2018, // signed 2011, in force 2018
  AR: 2019,
  VE: 9999,
};

// ---------------------------------------------------------------------------------------------
// 12. OPEN_SKIES_CA - same shape for CANADIAN carriers. Canada's "Blue Sky" policy dates only
//     from 2006 and is far more restrictive: most long-haul markets stay on negotiated
//     bilaterals with capped frequencies (9999).
// ---------------------------------------------------------------------------------------------
export const OPEN_SKIES_CA = {
  US: 1995, // transborder Open Skies (fully open incl. cargo/fifth freedoms 2007)
  // Europe
  GB: 2006, IE: 2007, IS: 2007,
  FR: 2009, NL: 2009, BE: 2009, DE: 2009, AT: 2009, ES: 2009, PT: 2009, IT: 2009, GR: 2009,
  DK: 2009, SE: 2009, FI: 2009, PL: 2009, CZ: 2009, // Canada-EU agreement, December 2009
  NO: 2009, // not EU; aligned with the Scandinavian (SAS) arrangements
  CH: 2011,
  TR: 9999, RU: 9999,
  // Middle East & Africa
  IL: 2015,
  AE: 9999, // famously capped (the Emirates/Etihad dispute)
  QA: 9999, EG: 9999, ZA: 9999, NG: 9999, MA: 9999, ET: 9999, KE: 9999,
  SA: 9999, JO: 9999, GH: 9999, // Saudi Arabia and Jordan: expanded bilaterals only
  // Asia
  KR: 2009,
  IN: 2022, // unlimited frequencies agreed November 2022
  JP: 9999, // expanded 2011, not open (Haneda restricted)
  CN: 9999, HK: 9999, TW: 9999, PH: 9999, SG: 9999, TH: 9999, VN: 9999,
  // Oceania
  NZ: 2009,
  AU: 9999, PF: 9999, FJ: 9999,
  CK: 9999,
  // Mexico
  MX: 2014, // expanded agreement
  // Caribbean - leisure states treated as effectively open from 1986
  BS: 1986, JM: 1986, DO: 1986, AW: 1986, BB: 1986, SX: 1986, KY: 1986, BM: 1986, TC: 1986, LC: 1986,
  CU: 1986, // no embargo: Canadian carriers have always flown sun charters to Cuba freely
  TT: 2010, CW: 2011,
  AG: 1986, // leisure state as above (formal Open Skies-type agreement May 2016)
  HT: 9999, // expanded agreement December 2013, never open
  // Central America
  CR: 2011, SV: 2011, HN: 2011, GT: 2011, PA: 2011, BZ: 2011,
  NI: 2012, // Open Skies-type agreement, January 2012
  // South America
  BR: 2011, CO: 2012,
  VE: 9999, EC: 9999, PE: 9999, CL: 9999, AR: 9999, UY: 9999,
  GY: 2014, // Open Skies-type agreement, November 2014
};

// ---------------------------------------------------------------------------------------------
// 13. ALLIANCES - the three global alliances. `year` = launch year; `hubs` = foreign partner hub
//     airports (outside US/Canada) whose beyond-gateway feed a member airline gains. Membership
//     is simplified to one list per alliance (partners actually joined over many years).
// ---------------------------------------------------------------------------------------------
export const ALLIANCES = [
  {
    id: 'star', name: 'Star Alliance', year: 1997,
    hubs: ['FRA', 'MUC', 'ZRH', 'VIE', 'CPH', 'ARN', 'OSL', 'BRU', 'LIS', 'WAW', 'IST', 'ATH', 'CAI', 'ADD', 'JNB', 'NRT', 'HND', 'ICN', 'PEK', 'TPE', 'SIN', 'BKK', 'DEL', 'BOM', 'AKL', 'BOG', 'PTY', 'SAL'],
    note: 'Founded May 1997 by Air Canada, Lufthansa, SAS, Thai and United. Hubs reflect Lufthansa Group, SAS (left for SkyTeam in 2024), TAP, LOT, Turkish, Aegean, EgyptAir, Ethiopian, South African, ANA, Asiana, Air China, EVA, Singapore, Thai, Air India, Air New Zealand, Avianca and Copa. Varig/TAM (GRU) omitted.',
  },
  {
    id: 'oneworld', name: 'oneworld', year: 1999,
    hubs: ['LHR', 'LGW', 'MAD', 'BCN', 'HKG', 'NRT', 'HND', 'SYD', 'MEL', 'DOH', 'SCL', 'LIM', 'CMN', 'NAN'],
    note: 'Launched February 1999 by American, British Airways, Canadian Airlines, Cathay Pacific and Qantas. Hubs reflect BA, Iberia, Cathay, JAL, Qantas, Qatar, LAN (SCL/LIM, left 2020), Royal Air Maroc and Fiji Airways. Aer Lingus (DUB) and Finnair (HEL) omitted.',
  },
  {
    id: 'skyteam', name: 'SkyTeam', year: 2000,
    hubs: ['CDG', 'AMS', 'FCO', 'MXP', 'SVO', 'ICN', 'PVG', 'TPE', 'MEX', 'GDL', 'MTY', 'CUN', 'EZE', 'NBO', 'SGN'],
    note: 'Launched June 2000 by Aeromexico, Air France, Delta and Korean Air. Hubs reflect Air France-KLM, Alitalia/ITA (left 2025), Aeroflot (suspended 2022), Korean, China Eastern, China Airlines, Aeromexico, Aerolineas Argentinas, Kenya Airways and Vietnam Airlines.',
  },
];

// ---------------------------------------------------------------------------------------------
// 14. USED_DUMPS - real (non-player) airline failures and fleet disposals that flood the used
//     aircraft market. `types` = aircraftId -> number of airframes released (WORLD-market counts,
//     before the game scales them); `priceMult` = temporary multiplier on used values for those
//     types (the game decides how fast it decays back to 1.0).
// ---------------------------------------------------------------------------------------------
export const USED_DUMPS = [
  {
    ym: '1982-02', title: 'Laker Airways collapses',
    text: "Sir Freddie Laker's Skytrain goes bust with debts of more than $400 million. Its DC-10s and brand-new A300s are repossessed by the banks.",
    types: { D10: 11, A30B: 3 }, priceMult: 0.75,
  },
  {
    ym: '1982-05', title: 'Braniff International ceases operations',
    text: 'Over-expanded after deregulation, Braniff shuts down overnight. Its entire rainbow-coloured fleet is parked at Dallas Love Field awaiting buyers.',
    types: { B722: 60, B721: 18, DC86: 9, B741: 3, B74S: 3 }, priceMult: 0.7,
  },
  {
    ym: '1983-01', title: 'First-generation jets retired',
    text: 'Fuel prices and the looming 1985 noise rules push the majors to dump their 707s and unconverted DC-8s. Desert storage yards are full; prices are near scrap.',
    types: { B703: 90, DC86: 20 }, priceMult: 0.6,
  },
  {
    ym: '1983-09', title: 'Continental files Chapter 11',
    text: 'Frank Lorenzo takes Continental into bankruptcy to void its labour contracts and restarts at a third of its former size. Surplus aircraft go on the market.',
    types: { B721: 12, DC91: 8, D10: 4 }, priceMult: 0.85,
  },
  {
    ym: '1984-07', title: 'Air Florida grounded',
    text: 'The deregulation darling runs out of cash and stops flying. Lessors are looking for new homes for its 737s.',
    types: { B732: 16, D13: 2 }, priceMult: 0.85,
  },
  {
    ym: '1989-11', title: 'Braniff (II) shuts down',
    text: 'The reborn Braniff fails after an over-ambitious move to Kansas City. Its 727s and nearly new A320s are available.',
    types: { B722: 20, A320: 6 }, priceMult: 0.85,
  },
  {
    ym: '1991-01', title: 'Eastern Air Lines liquidated',
    text: 'After two years of strikes and bankruptcy, Eastern stops flying at midnight on 18 January. Trustees are auctioning well over 150 aircraft.',
    types: { B722: 60, DC93: 50, L101: 20, A30B: 18, B752: 20 }, priceMult: 0.65,
  },
  {
    ym: '1991-11', title: 'Midway Airlines shuts down',
    text: 'The Chicago carrier runs out of cash after a rescue by Northwest falls through. Its DC-9 and MD-80 fleet is up for grabs.',
    types: { DC93: 35, DC91: 10, MD82: 8, B732: 8 }, priceMult: 0.8,
  },
  {
    ym: '1991-12', title: 'Pan Am ceases operations',
    text: 'The Clipper era ends after 64 years. Whatever was not already sold to Delta and United - ageing 747s, 727s and Airbuses - goes to the highest bidder.',
    types: { B741: 25, B742: 8, B722: 40, A310: 20, A30B: 12 }, priceMult: 0.65,
  },
  {
    ym: '1992-06', title: 'Desert parking lots overflow',
    text: 'Recession, the Gulf War and record airline losses leave some 1,000 jets parked in Mojave and Marana. Early widebodies and first-generation narrowbodies are almost unsellable.',
    types: { B741: 30, D10: 25, L101: 30, B721: 60, B703: 30, DC86: 15, A30B: 15 }, priceMult: 0.7,
  },
  {
    ym: '1998-09', title: 'Asian carriers shed widebodies',
    text: 'Philippine Airlines shuts down and Garuda, Thai and Korean defer or return aircraft as the Asian crisis bites. Young long-haul jets are suddenly cheap.',
    types: { B744: 8, A343: 8, A333: 8, MD11: 6, B742: 12, A306: 10 }, priceMult: 0.8,
  },
  {
    ym: '1999-10', title: 'Stage 2 fleets retired',
    text: 'With the 1 January 2000 noise deadline weeks away, airlines retire every jet not worth a hushkit. Stage 2 aircraft can only be sold outside North America.',
    types: { B721: 80, B722: 50, B732: 60, DC91: 40, DC93: 30 }, priceMult: 0.6,
  },
  {
    ym: '2000-07', title: 'Air Canada absorbs Canadian Airlines',
    text: 'Air Canada completes its takeover of Canadian Airlines and rationalises the combined fleet. Older 737s, DC-9s and DC-10s are disposed of.',
    types: { B732: 25, DC93: 15, D13: 8 }, priceMult: 0.85,
  },
  {
    ym: '2001-04', title: 'American buys TWA out of bankruptcy',
    text: "TWA's third bankruptcy is its last. American keeps the newer jets and retires the rest.",
    types: { DC93: 30, B722: 20, B762: 10 }, priceMult: 0.85,
  },
  {
    ym: '2001-10', title: 'Swissair and Sabena collapse',
    text: 'Swissair is grounded for lack of cash and takes Sabena down with it. Liquidators are selling modern Airbuses and the world\'s largest MD-11 passenger fleet.',
    types: { MD11: 19, A332: 20, A333: 4, A343: 4, A320: 25, A319: 20, A321: 12, MD83: 10, B733: 6, B735: 6 }, priceMult: 0.75,
  },
  {
    ym: '2001-11', title: 'Post-September 11 fleet parkings',
    text: 'Airlines cut capacity 20% and send more than 1,000 aircraft to the desert, most never to return. Three-engined jets and first-generation 737s are worth little more than their engines.',
    types: { B722: 250, B732: 150, DC93: 60, MD82: 40, B733: 30, D10: 40, D13: 30, L101: 30, B741: 20, B742: 40, B762: 20, A30B: 15 }, priceMult: 0.6,
  },
  {
    ym: '2001-12', title: 'Canada 3000 collapses',
    text: "Canada's second-largest airline, bloated by its takeovers of Royal and CanJet, fails overnight. Its leased Airbuses and 757s return to lessors.",
    types: { B752: 7, A320: 8, A319: 5, A332: 4, A310: 6, B732: 12 }, priceMult: 0.85,
  },
  {
    ym: '2002-08', title: 'US Airways files Chapter 11',
    text: 'US Airways enters bankruptcy and hands back its oldest jets; Vanguard and the second Midway also fold this summer.',
    types: { MD82: 31, B732: 60, B733: 15 }, priceMult: 0.75,
  },
  {
    ym: '2003-04', title: 'SARS, war and restructurings',
    text: 'United is in Chapter 11, Air Canada files for creditor protection and Asian carriers ground fleets during SARS. Widebodies and classic 737s flood the market.',
    types: { B744: 15, B742: 20, B743: 8, B762: 20, MD11: 10, D13: 15, B732: 40, B733: 20 }, priceMult: 0.75,
  },
  {
    ym: '2005-03', title: 'Jetsgo grounded',
    text: 'The Montreal discounter stops flying on the eve of March break, stranding 17,000 passengers. Its MD-83s are parked in Quebec City.',
    types: { MD83: 14 }, priceMult: 0.85,
  },
  {
    ym: '2005-09', title: 'Delta and Northwest file Chapter 11',
    text: 'Both file on the same day and use bankruptcy to shed old fleets; Independence Air follows in January. DC-9s, DC-10s and early 767s head for the desert.',
    types: { B762: 15, B732: 50, D13: 22, DC93: 40, B742: 10, A319: 12 }, priceMult: 0.75,
  },
  {
    ym: '2008-04', title: 'ATA, Aloha and Skybus fail in one week',
    text: 'Record fuel prices kill three US airlines within days of each other (Frontier files too). Their fleets are returned to lessors.',
    types: { B752: 12, B738: 12, B732: 20, B737: 8, A319: 12, D13: 6, L105: 4 }, priceMult: 0.85,
  },
  {
    ym: '2008-11', title: 'Fuel-spike and credit-crunch retirements',
    text: 'After $4 fuel and a collapse in demand, airlines worldwide park their thirstiest jets for good. MD-80s and classic 737s and 747s are plentiful and cheap.',
    types: { MD82: 80, B733: 80, B734: 40, B735: 40, DC93: 30, B742: 40, B743: 15, A306: 20, B762: 20, A30B: 15 }, priceMult: 0.65,
  },
  {
    ym: '2010-08', title: 'Mexicana stops flying',
    text: "Latin America's oldest airline suspends operations after 89 years. Lessors repossess its Airbus fleet.",
    types: { A320: 26, A319: 24, B76E: 4, A332: 2 }, priceMult: 0.85,
  },
  {
    ym: '2012-02', title: 'Spanair, Malev and Kingfisher fail; American restructures',
    text: 'European and Indian failures put dozens of A320s back on the market while American, in Chapter 11, accelerates retirement of its MD-80s and 757s.',
    types: { A320: 45, A321: 10, A332: 5, MD82: 50, MD83: 20, B752: 15, B737: 6 }, priceMult: 0.8,
  },
  {
    ym: '2015-01', title: 'Four-engine exodus',
    text: 'With efficient big twins arriving, airlines retire 747-400s and A340s years ahead of plan. Values for four-engined jets collapse.',
    types: { B744: 70, A343: 50, A346: 15, MD11: 20 }, priceMult: 0.65,
  },
  {
    ym: '2017-10', title: 'Air Berlin and Monarch collapse',
    text: "Germany's second-largest airline and Britain's Monarch fail within weeks of each other. Around 200 mostly young Airbuses are looking for operators.",
    types: { A320: 60, A321: 45, A319: 15, A332: 17, B738: 15 }, priceMult: 0.85,
  },
  {
    ym: '2019-04', title: 'Jet Airways and WOW air grounded',
    text: 'Jet Airways, WOW air and (in September) Thomas Cook all cease operations this year. Lessors are remarketing their fleets.',
    types: { B738: 80, A332: 20, A333: 10, A321: 35, A320: 25, B752: 15 }, priceMult: 0.85,
  },
  {
    ym: '2020-05', title: 'COVID-19 retirements',
    text: 'With two-thirds of the world fleet grounded, airlines retire entire types overnight: 747-400s, A340s, 757s, 767s and MD-80s. Buyers with cash can name their price.',
    types: { B744: 150, B763: 90, B752: 120, B772: 80, A332: 60, A333: 40, A343: 60, A346: 60, MD88: 47, MD83: 30, B737: 60, A319: 80, A320: 100 }, priceMult: 0.6,
  },
];

// ---------------------------------------------------------------------------------------------
// 15. REGULATION - scalar regulatory / industry milestones. Dates are "YYYY-MM" strings or years.
// ---------------------------------------------------------------------------------------------
export const REGULATION = {
  usFareFreedom: '1983-01',     // CAB domestic fare authority ends; before this, fares must stay inside the regulated band
  caDeregulation: '1988-01',    // National Transportation Act: free entry and pricing in (southern) Canadian domestic markets
  transborderOpen: '1995-02',   // US-Canada Open Skies: any transborder route without authority
  etops120: 1985,               // twins allowed up to 120 min from a diversion airport (North Atlantic opens to the 767/A310)
  etops180: 1988,               // 180-min ETOPS (transpacific and all oceanic twin operations)
  stage3DeadlineUS: '2000-01',  // Stage 2 jets banned from US operations
  stage3DeadlineCA: '2002-04',  // Chapter 2 jets banned from Canadian operations
  ordSlotsEnd: 2002,            // High Density Rule slot controls at Chicago O'Hare end (July 2002)
  ewrSlots: [2008, 2016],       // Newark slot-controlled (Level 3) from 2008 until October 2016
  lgaPerimeterFrom: 1984,       // LaGuardia perimeter rule formalised
  lgaPerimeterMi: 1500,         // statute miles (Denver grandfathered; Saturdays exempt)
  dcaPerimeter: [               // Washington National nonstop perimeter, statute miles
    { from: 1981, mi: 1000 },
    { from: 1986, mi: 1250 },
  ],
  wright: [                     // Dallas Love Field: states reachable nonstop on aircraft with more than 56 seats
    { from: 1981, states: ['TX', 'LA', 'AR', 'OK', 'NM'] },
    { from: 1997, states: ['TX', 'LA', 'AR', 'OK', 'NM', 'AL', 'MS', 'KS'] },       // Shelby Amendment
    { from: 2005, states: ['TX', 'LA', 'AR', 'OK', 'NM', 'AL', 'MS', 'KS', 'MO'] }, // Bond Amendment
    { from: '2014-10', states: 'ALL' },                                              // full repeal
  ],
  ffpFrom: '1981-05',           // frequent-flyer programmes available (AAdvantage launch)
  cobrandFrom: 1987,            // co-branded credit cards / mileage sales to banks
  hedgingFrom: 1989,            // jet fuel hedging instruments available
  allianceFrom: 1997,           // global alliances can be joined (Star Alliance launch)
  hndIntlFrom: 2010,            // Tokyo Haneda reopens to long-haul international flights
};
