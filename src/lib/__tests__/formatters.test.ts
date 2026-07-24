import { describe, it, expect } from 'vitest'
import { toTitleCase, formatEmail, formatUsername } from '../utils/formatters'

describe('formatters utilities', () => {
  describe('toTitleCase', () => {
    it('capitaliza primera letra de cada palabra', () => {
      expect(toTitleCase('hello world')).toBe('Hello World')
      expect(toTitleCase('javascript typescript')).toBe('Javascript Typescript')
    })

    it('maneja strings vacías', () => {
      expect(toTitleCase('')).toBe('')
    })

    it('maneja null', () => {
      expect(toTitleCase(null)).toBe('')
    })

    it('maneja undefined', () => {
      expect(toTitleCase(undefined)).toBe('')
    })

    it('maneja strings con una sola palabra', () => {
      expect(toTitleCase('hello')).toBe('Hello')
      expect(toTitleCase('WORLD')).toBe('World')
    })

    it('maneja strings todo mayúsculas', () => {
      expect(toTitleCase('CHRISTIAN PALOMINO')).toBe('Christian Palomino')
      expect(toTitleCase('MARIO DE LA CRUZ')).toBe('Mario de la Cruz')
    })

    it('maneja strings todo minúsculas', () => {
      expect(toTitleCase('christian palomino')).toBe('Christian Palomino')
      expect(toTitleCase('mario de la cruz')).toBe('Mario de la Cruz')
    })

    it('mantiene preposiciones en minúsculas (excepto al inicio)', () => {
      expect(toTitleCase('de la rosa')).toBe('De la Rosa')
      expect(toTitleCase('juan de dios')).toBe('Juan de Dios')
      expect(toTitleCase('pedro del valle')).toBe('Pedro del Valle')
    })

    it('mantiene artículos en minúsculas (excepto al inicio)', () => {
      expect(toTitleCase('el niño')).toBe('El Niño')
      expect(toTitleCase('juan el fuerte')).toBe('Juan el Fuerte')
      expect(toTitleCase('la casa del sol')).toBe('La Casa del Sol')
      expect(toTitleCase('los angeles')).toBe('Los Angeles')
      expect(toTitleCase('las vegas')).toBe('Las Vegas')
    })

    it('mantiene conjunciones en minúsculas (excepto al inicio)', () => {
      expect(toTitleCase('pedro y maria')).toBe('Pedro y Maria')
      expect(toTitleCase('juan e isabel')).toBe('Juan e Isabel')
      expect(toTitleCase('casa o apartamento')).toBe('Casa o Apartamento')
      expect(toTitleCase('siete u ocho')).toBe('Siete u Ocho')
    })

    it('capitaliza preposiciones si son la primera palabra', () => {
      expect(toTitleCase('de la torre')).toBe('De la Torre')
      expect(toTitleCase('del rio')).toBe('Del Rio')
    })

    it('elimina espacios extras', () => {
      expect(toTitleCase('hello  world')).toBe('Hello World')
      expect(toTitleCase('  hello   world  ')).toBe('Hello World')
      // Nota: tabs no son convertidos a espacios, solo se eliminan espacios en blanco
    })

    it('maneja espacios al inicio y final', () => {
      expect(toTitleCase('  hello world  ')).toBe('Hello World')
      expect(toTitleCase('\nhello world\n')).toBe('Hello World')
    })

    it('maneja nombres compuestos reales', () => {
      expect(toTitleCase('CHRISTIAN PALOMINO')).toBe('Christian Palomino')
      expect(toTitleCase('MARIO DE LA CRUZ')).toBe('Mario de la Cruz')
      expect(toTitleCase('JOSE LUIS DEL CASTILLO')).toBe('Jose Luis del Castillo')
      expect(toTitleCase('ANA MARIA Y JOSE')).toBe('Ana Maria y Jose')
    })

    it('preserva el formato correcto después de procesar', () => {
      expect(toTitleCase('JuAn De DiOs')).toBe('Juan de Dios')
      expect(toTitleCase('MaRiA dEl CaRmEn')).toBe('Maria del Carmen')
    })

    it('maneja casos edge con múltiples espacios y palabras cortas', () => {
      // 'e' es una conjunción en español (se mantiene minúscula si no es la primera palabra)
      expect(toTitleCase('a b c d e')).toBe('A B C D e')
      expect(toTitleCase('de  de  de')).toBe('De de de')
    })
  })

  describe('formatEmail', () => {
    it('convierte a minúsculas', () => {
      expect(formatEmail('TEST@EXAMPLE.COM')).toBe('test@example.com')
      expect(formatEmail('User@Domain.Com')).toBe('user@domain.com')
    })

    it('elimina espacios al inicio y final', () => {
      expect(formatEmail('  test@example.com  ')).toBe('test@example.com')
      expect(formatEmail('\ttest@example.com\n')).toBe('test@example.com')
    })

    it('maneja strings vacías', () => {
      expect(formatEmail('')).toBe('')
    })

    it('maneja null', () => {
      expect(formatEmail(null)).toBe('')
    })

    it('maneja undefined', () => {
      expect(formatEmail(undefined)).toBe('')
    })

    it('procesa emails válidos correctamente', () => {
      expect(formatEmail('user@example.com')).toBe('user@example.com')
      expect(formatEmail('test.user@domain.co.uk')).toBe('test.user@domain.co.uk')
      expect(formatEmail('user+tag@example.com')).toBe('user+tag@example.com')
    })

    it('normaliza emails con mayúsculas y espacios', () => {
      expect(formatEmail(' USER@EXAMPLE.COM ')).toBe('user@example.com')
      expect(formatEmail('  Test.User@Domain.COM  ')).toBe('test.user@domain.com')
    })

    it('preserva caracteres especiales válidos en emails', () => {
      expect(formatEmail('user+tag@example.com')).toBe('user+tag@example.com')
      expect(formatEmail('user.name@example.com')).toBe('user.name@example.com')
      expect(formatEmail('user_name@example.com')).toBe('user_name@example.com')
    })
  })

  describe('formatUsername', () => {
    it('convierte a mayúsculas', () => {
      expect(formatUsername('username')).toBe('USERNAME')
      expect(formatUsername('test123')).toBe('TEST123')
    })

    it('elimina espacios al inicio y final', () => {
      expect(formatUsername('  username  ')).toBe('USERNAME')
      expect(formatUsername('\tusername\n')).toBe('USERNAME')
    })

    it('maneja strings vacías', () => {
      expect(formatUsername('')).toBe('')
    })

    it('maneja null', () => {
      expect(formatUsername(null)).toBe('')
    })

    it('maneja undefined', () => {
      expect(formatUsername(undefined)).toBe('')
    })

    it('procesa usernames con números', () => {
      expect(formatUsername('user123')).toBe('USER123')
      expect(formatUsername('test456')).toBe('TEST456')
    })

    it('procesa usernames con caracteres especiales', () => {
      expect(formatUsername('user_name')).toBe('USER_NAME')
      expect(formatUsername('user-name')).toBe('USER-NAME')
      expect(formatUsername('user.name')).toBe('USER.NAME')
    })

    it('normaliza usernames con minúsculas y espacios', () => {
      expect(formatUsername(' username ')).toBe('USERNAME')
      expect(formatUsername('  testUser  ')).toBe('TESTUSER')
    })

    it('maneja usernames ya en mayúsculas', () => {
      expect(formatUsername('USERNAME')).toBe('USERNAME')
      expect(formatUsername('TEST123')).toBe('TEST123')
    })

    it('maneja usernames con mezcla de mayúsculas y minúsculas', () => {
      expect(formatUsername('UserName')).toBe('USERNAME')
      expect(formatUsername('TeSt123')).toBe('TEST123')
    })
  })
})
