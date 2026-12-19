-- =============================================================================
-- Migration 05: Locale-Independent Multilingual & Diacritic-Insensitive Search
-- Target: PostgreSQL 16+ (works cleanly even under LC_CTYPE = 'C')
-- Supports Turkish (Ç/ç, Ş/ş, Ğ/ğ, Ö/ö, Ü/ü, İ/ı), European accents,
-- Cyrillic (Russian), Greek, Arabic (with harakat stripping), and CJK.
-- =============================================================================

CREATE OR REPLACE FUNCTION natdex_norm(input TEXT)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
STRICT
AS $$
    SELECT TRANSLATE(
        LOWER(
            REGEXP_REPLACE(
                input,
                E'[\u0300-\u036f\u064B-\u065F\u0670]',
                '',
                'g'
            )
        ),
        'ÀÁÂÃÄÅĀĂĄàáâãäåāăąÇĆĈĊČçćĉċčĎĐďđÈÉÊËĒĔĖĘĚèéêëēĕėęěĜĞĠĢĝğġģĤĦĥħÌÍÎÏĨĪĬĮİìíîïĩīĭįıĴĵĶķĹĻĽĿŁĺļľŀłÑŃŅŇñńņňÒÓÔÕÖØŌŎŐòóôõöøōŏőŔŖŘŕŗřŚŜŞŠśŝşšŢŤŦţťŧÙÚÛÜŨŪŬŮŰŲùúûüũūŭůűųŴŵÝŶŸýŷÿŹŻŽźżžАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ',
        'aaaaaaaaaaaaaaaaaaccccccccccddddeeeeeeeeeeeeeeeeeegggggggghhhhiiiiiiiiiiiiiiiiiijjkkllllllllllnnnnnnnnoooooooooooooooooorrrrrrssssssssttttttuuuuuuuuuuuuuuuuuuuuwwyyyyyyzzzzzzабвгдеёжзийклмнопрстуфхцчшщъыьэюяαβγδεζηθικλμνξοπρστυφχψω'
    );
$$;

CREATE INDEX IF NOT EXISTS idx_species_common_names_norm
    ON species_common_names (natdex_norm(common_name));
