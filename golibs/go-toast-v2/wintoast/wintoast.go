// Package wintoast — стаб COM-части go-toast (не используется в Phonny).
package wintoast

// IClassFactory — заглушка типа COM-фабрики.
type IClassFactory struct{}

// ClassFactory — единственный экземпляр, на который ссылается wails.
var ClassFactory = &IClassFactory{}

// registerClassFactory — реальная регистрация COM-фабрики не нужна.
func registerClassFactory(factory *IClassFactory) error { return nil }
