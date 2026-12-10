<?php

namespace App\Modules\Outlet\Support;

/**
 * OT-08: reads a point written by hand or copied from a map app, the same way
 * the form does (frontend lib/geo.ts):
 *   "-7.5559, 110.8317"  "-7.5559 110.8317"  "-7.5559;110.8317"
 *   "-7,5559, 110,8317" (decimal commas)  or a Google Maps link with @lat,lng / q=lat,lng.
 */
final class Coordinates
{
    public const SOURCES = ['map', 'gps', 'manual', 'import'];

    /** Roughly Indonesia, with some sea around it: outside it a point is likely a mistake. */
    public const INDONESIA = ['south' => -11.5, 'north' => 6.5, 'west' => 94.0, 'east' => 141.5];

    /**
     * @return array{0: float, 1: float}|null [latitude, longitude]
     */
    public static function parse(string $text): ?array
    {
        $text = trim($text);
        if ($text === '') {
            return null;
        }

        if (preg_match('/[@=](-?\d{1,3}\.\d+),\s*(-?\d{1,3}\.\d+)/', $text, $m)) {
            return self::pair($m[1], $m[2]);
        }

        $parts = preg_split('/\s*;\s*|\s*,\s+|\s+/', $text, -1, PREG_SPLIT_NO_EMPTY) ?: [];
        if (count($parts) !== 2) {
            $commas = substr_count($text, ',');
            $parts = match ($commas) {
                1 => explode(',', $text),
                // Decimal commas on both numbers: "-7,5559,110,8317"
                3 => (function () use ($text) {
                    $pieces = explode(',', $text);

                    return [$pieces[0].','.$pieces[1], $pieces[2].','.$pieces[3]];
                })(),
                default => [],
            };
        }

        return count($parts) === 2 ? self::pair($parts[0], $parts[1]) : null;
    }

    public static function isValid(float $latitude, float $longitude): bool
    {
        return $latitude >= -90 && $latitude <= 90 && $longitude >= -180 && $longitude <= 180;
    }

    public static function inIndonesia(float $latitude, float $longitude): bool
    {
        $box = self::INDONESIA;

        return $latitude >= $box['south'] && $latitude <= $box['north']
            && $longitude >= $box['west'] && $longitude <= $box['east'];
    }

    /** "-7.5559000, 110.8317000" → "-7.5559, 110.8317" for history and exports. */
    public static function format(float|string|null $latitude, float|string|null $longitude): string
    {
        if ($latitude === null || $longitude === null || $latitude === '' || $longitude === '') {
            return '(kosong)';
        }

        return self::number((float) $latitude).', '.self::number((float) $longitude);
    }

    private static function number(float $value): string
    {
        return rtrim(rtrim(number_format($value, 7, '.', ''), '0'), '.');
    }

    /**
     * @return array{0: float, 1: float}|null
     */
    private static function pair(string $latitude, string $longitude): ?array
    {
        $lat = self::decimal($latitude);
        $lng = self::decimal($longitude);
        if ($lat === null || $lng === null || ! self::isValid($lat, $lng)) {
            return null;
        }

        return [round($lat, 7), round($lng, 7)];
    }

    private static function decimal(string $value): ?float
    {
        $value = str_replace(',', '.', trim($value));

        return preg_match('/^-?\d{1,3}(\.\d+)?$/', $value) ? (float) $value : null;
    }
}
