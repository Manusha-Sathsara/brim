"use client";

import { ReactNode, useRef, useState } from "react";

interface ParallaxTiltSurfaceProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
  glareColor?: string;
}

