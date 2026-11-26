"use client"

import * as React from "react"
import { motion } from "motion/react"

interface ShiningTextProps {
  text: string
  className?: string
}

export function ShiningText({ text, className }: ShiningTextProps) {
  return (
    <motion.span
      className={className}
      style={{
        background: "linear-gradient(110deg, #9ca3af 25%, #ffffff 45%, #FF7A00 55%, #9ca3af 75%)",
        backgroundSize: "200% 100%",
        WebkitBackgroundClip: "text",
        WebkitTextFillColor: "transparent",
        backgroundClip: "text",
        fontSize: 13,
        fontWeight: 500,
        display: "inline-block",
      }}
      initial={{ backgroundPosition: "200% 0" }}
      animate={{ backgroundPosition: "-200% 0" }}
      transition={{
        repeat: Infinity,
        duration: 2,
        ease: "linear",
      }}
    >
      {text}
    </motion.span>
  )
}
