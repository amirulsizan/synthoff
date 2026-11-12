import type { IfdKind } from "./tiff";

export const IFD0_TAGS: Record<number, string> = {
  0x010e: "ImageDescription",
  0x010f: "Make",
  0x0110: "Model",
  0x0112: "Orientation",
  0x011a: "XResolution",
  0x011b: "YResolution",
  0x0128: "ResolutionUnit",
  0x0131: "Software",
  0x0132: "DateTime",
  0x013b: "Artist",
  0x013c: "HostComputer",
  0x0213: "YCbCrPositioning",
  0x8298: "Copyright",
  0x8769: "ExifIFDPointer",
  0x8825: "GPSInfoIFDPointer",
  0x83bb: "IPTC-NAA",
  0x02bc: "XMLPacket",
  0x9c9b: "XPTitle",
  0x9c9c: "XPComment",
  0x9c9d: "XPAuthor",
  0x9c9e: "XPKeywords",
  0x9c9f: "XPSubject",
  0xc4a5: "PrintImageMatching",
  0x0100: "ImageWidth",
  0x0101: "ImageLength",
  0x0102: "BitsPerSample",
  0x0103: "Compression",
  0x0106: "PhotometricInterpretation",
  0x0115: "SamplesPerPixel",
  0x0201: "JPEGInterchangeFormat",
  0x0202: "JPEGInterchangeFormatLength",
};

export const EXIF_TAGS: Record<number, string> = {
  0x829a: "ExposureTime",
  0x829d: "FNumber",
  0x8822: "ExposureProgram",
  0x8827: "ISOSpeedRatings",
  0x8830: "SensitivityType",
  0x9000: "ExifVersion",
  0x9003: "DateTimeOriginal",
  0x9004: "DateTimeDigitized",
  0x9010: "OffsetTime",
  0x9011: "OffsetTimeOriginal",
  0x9012: "OffsetTimeDigitized",
  0x9101: "ComponentsConfiguration",
  0x9201: "ShutterSpeedValue",
  0x9202: "ApertureValue",
  0x9203: "BrightnessValue",
  0x9204: "ExposureBiasValue",
  0x9205: "MaxApertureValue",
  0x9207: "MeteringMode",
  0x9208: "LightSource",
  0x9209: "Flash",
  0x920a: "FocalLength",
  0x927c: "MakerNote",
  0x9286: "UserComment",
  0x9290: "SubSecTime",
  0x9291: "SubSecTimeOriginal",
  0x9292: "SubSecTimeDigitized",
  0xa000: "FlashpixVersion",
  0xa001: "ColorSpace",
  0xa002: "PixelXDimension",
  0xa003: "PixelYDimension",
  0xa005: "InteroperabilityIFDPointer",
  0xa217: "SensingMethod",
  0xa300: "FileSource",
  0xa301: "SceneType",
  0xa401: "CustomRendered",
  0xa402: "ExposureMode",
  0xa403: "WhiteBalance",
  0xa404: "DigitalZoomRatio",
  0xa405: "FocalLengthIn35mmFilm",
  0xa406: "SceneCaptureType",
  0xa420: "ImageUniqueID",
  0xa430: "CameraOwnerName",
  0xa431: "BodySerialNumber",
  0xa432: "LensSpecification",
  0xa433: "LensMake",
  0xa434: "LensModel",
  0xa435: "LensSerialNumber",
  0xa460: "CompositeImage",
};

export const GPS_TAGS: Record<number, string> = {
  0x0000: "GPSVersionID",
  0x0001: "GPSLatitudeRef",
  0x0002: "GPSLatitude",
  0x0003: "GPSLongitudeRef",
  0x0004: "GPSLongitude",
  0x0005: "GPSAltitudeRef",
  0x0006: "GPSAltitude",
  0x0007: "GPSTimeStamp",
  0x000c: "GPSSpeedRef",
  0x000d: "GPSSpeed",
  0x0010: "GPSImgDirectionRef",
  0x0011: "GPSImgDirection",
  0x0012: "GPSMapDatum",
  0x001b: "GPSProcessingMethod",
  0x001d: "GPSDateStamp",
};

export const INTEROP_TAGS: Record<number, string> = {
  0x0001: "InteroperabilityIndex",
  0x0002: "InteroperabilityVersion",
};

export function tagName(kind: IfdKind, tag: number): string {
  const dict = kind === "gps" ? GPS_TAGS : kind === "exif" ? EXIF_TAGS : kind === "interop" ? INTEROP_TAGS : IFD0_TAGS;
  return dict[tag] ?? EXIF_TAGS[tag] ?? IFD0_TAGS[tag] ?? `Tag 0x${tag.toString(16).padStart(4, "0")}`;
}

/** Tags in IFD0 / EXIF IFD that identify a person or a specific device. */
export const PERSONAL_IFD0_TAGS = [0x013b, 0x9c9d, 0x013c];
export const PERSONAL_EXIF_TAGS = [0xa430, 0xa431, 0xa435, 0x927c];

export const ORIENTATION_LABEL: Record<number, string> = {
  1: "Normal",
  2: "Mirrored horizontally",
  3: "Rotated 180°",
  4: "Mirrored vertically",
  5: "Mirrored horizontally, rotated 270° CW",
  6: "Rotated 90° CW",
  7: "Mirrored horizontally, rotated 90° CW",
  8: "Rotated 270° CW",
};

export const COLOR_SPACE_LABEL: Record<number, string> = {
  1: "sRGB",
  2: "Adobe RGB",
  0xffff: "Uncalibrated",
};

export const COMPOSITE_IMAGE_LABEL: Record<number, string> = {
  0: "Unknown",
  1: "Not a composite image",
  2: "General composite image",
  3: "Composite image captured while shooting",
};
