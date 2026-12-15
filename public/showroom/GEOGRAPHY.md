# V5.1 geographic basemap

Coastline derived from GSHHG/GSHHS intermediate-resolution land polygons distributed with Basemap; clipped, simplified (0.027° Java overview / 0.009° regional), projected to screen coordinates. Source: Paul Wessel and Walter H. F. Smith, https://www.soest.hawaii.edu/wessel/gshhg/ ; NOAA NCEI https://www.ngdc.noaa.gov/mgg/shorelines/shorelines.html . See original dataset LGPL licensing and attribution. The embedded geometry is an offline cartographic derivative, not a navigational survey.

The electrical model is a fictional, reduced training network, not a copy of PLN's station locations, circuit inventory, topology or operating state. Public references for the regional interconnection concept: PLN RUPTL 2021–2030 (ESDM JDIH), PLN IPTD-II https://www.pln.co.id/indonesia-power-transmission-development-fase-ii-iptd-ii-id and public reporting of the northern 500 kV corridor https://www.antaranews.com/berita/2830625/pln-operasikan-transmisi-1181-kms-topang-listrik-di-jawa-bali .

22 buses, 31 branches; geographic and electrical data are shared across the two runtime map views. Synthetic injections and reactances are calibrated to plausible nominal bay currents; DC solver recalculates flows after topology changes. Nominal voltage and assumed PF 0.98 are used to estimate current; no AC voltage or reactive-power solution. No real utility connection.

Regression at d0f8218: 360 normal-state samples, 342.99–1272.15 A, max nodal residual 3.64e-12 MW; six isolation/ground/restore checks passed. JavaScript syntax passed. Browser and Raspberry Pi acceptance remain outstanding.
