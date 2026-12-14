package main

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"image/png"
	"math"
	"os"

	"github.com/fogleman/gg"
)

const accent = "#4f8cff"
const base = 512

func drawLogo() *gg.Context {
	dc := gg.NewContext(base, base)
	cx, cy := float64(base)/2, float64(base)/2

	// 9-стороннее «печенье» (M3 Expressive) с округлыми углами:
	// заливка + обводка с round join даёт скругление углов.
	R := 225.0
	dc.SetLineJoin(gg.LineJoinRound)
	dc.SetLineWidth(R * 0.26)
	dc.Push()
	dc.DrawRegularPolygon(9, cx, cy, R, math.Pi/9)
	dc.SetHexColor(accent)
	dc.FillStroke()
	dc.Pop()

	// Корпус телефона — белый скруглённый прямоугольник.
	bw, bh := 118.0, 196.0
	bx, by := cx-bw/2, cy-bh/2-6
	dc.DrawRoundedRectangle(bx, by, bw, bh, 30)
	dc.SetRGB(1, 1, 1)
	dc.Fill()

	// Экран — акцентная вставка с полем корпуса.
	m := 16.0
	dc.DrawRoundedRectangle(bx+m, by+m, bw-2*m, bh-2*m-26, 18)
	dc.SetHexColor(accent)
	dc.Fill()

	// «Кнопка/полоса» внизу корпуса.
	dc.DrawRoundedRectangle(cx-16, by+bh-20, 32, 7, 3.5)
	dc.SetRGB(1, 1, 1)
	dc.Fill()

	return dc
}

func savePng(dc *gg.Context, path string) error {
	return dc.SavePNG(path)
}

func scaleTo(dc *gg.Context, size int) []byte {
	s := gg.NewContext(size, size)
	s.Scale(float64(size) / float64(base))
	s.DrawImage(dc.Image(), 0, 0)
	var buf bytes.Buffer
	if err := png.Encode(&buf, s.Image()); err != nil {
		panic(err)
	}
	return buf.Bytes()
}

// ICO с PNG-фреймами (Vista+).
func writeIco(frames map[int][]byte, path string) error {
	sizes := []int{256, 48, 32, 16}
	var out bytes.Buffer
	binary.Write(&out, binary.LittleEndian, uint16(0)) // reserved
	binary.Write(&out, binary.LittleEndian, uint16(1)) // type icon
	binary.Write(&out, binary.LittleEndian, uint16(len(sizes)))

	offset := 6 + 16*len(sizes)
	for _, s := range sizes {
		b := byte(s)
		if s == 256 {
			b = 0
		}
		out.WriteByte(b) // width
		out.WriteByte(b) // height
		out.WriteByte(0) // palette
		out.WriteByte(0) // reserved
		binary.Write(&out, binary.LittleEndian, uint16(1))  // planes
		binary.Write(&out, binary.LittleEndian, uint16(32)) // bpp
		binary.Write(&out, binary.LittleEndian, uint32(len(frames[s])))
		binary.Write(&out, binary.LittleEndian, uint32(offset))
		offset += len(frames[s])
	}
	for _, s := range sizes {
		out.Write(frames[s])
	}
	return os.WriteFile(path, out.Bytes(), 0o644)
}

func main() {
	dc := drawLogo()
	if err := savePng(dc, "logo-512.png"); err != nil {
		fmt.Println("png:", err)
		os.Exit(1)
	}
	frames := map[int][]byte{
		256: scaleTo(dc, 256),
		48:  scaleTo(dc, 48),
		32:  scaleTo(dc, 32),
		16:  scaleTo(dc, 16),
	}
	if err := writeIco(frames, "phonny.ico"); err != nil {
		fmt.Println("ico:", err)
		os.Exit(1)
	}
	fmt.Println("ok: logo-512.png, phonny.ico")
}
