# SistemaSegurosDesktop

Aplicación de escritorio para la gestión administrativa y operativa de una oficina de seguros y trámites vehiculares. Su objetivo es centralizar la información de clientes, vehículos, ventas, pólizas, trámites y movimientos financieros en una plataforma local, sencilla de utilizar y fácil de mantener.

## 🚀 Tecnologías

- **Electron:** aplicación de escritorio para Windows.
- **React:** construcción de la interfaz de usuario.
- **Vite:** entorno de desarrollo y compilación.
- **TypeScript:** tipado estático y mantenimiento del código.
- **MySQL 8:** almacenamiento local de la información.
- **mysql2:** conexión con la base de datos desde el proceso principal de Electron.

## 📋 Funcionalidades previstas

La aplicación se desarrollará por módulos, según las necesidades del negocio.

- **Clientes:** registro y consulta de información de clientes.
- **Vehículos:** administración de vehículos asociados a los clientes.
- **Seguros y pólizas:** gestión de aseguradoras, pólizas y vencimientos.
- **Trámites vehiculares:** control de operaciones como traspasos, impuestos, radicaciones, traslados y duplicados de placas.
- **Ventas y pagos:** registro y seguimiento de operaciones comerciales.
- **Control financiero:** administración de ingresos, gastos, comisiones y cuentas pendientes.
- **Reportes:** consultas, estadísticas y reportes de gestión.
- **Importación de Excel:** migración de información histórica al sistema.
- **Copias de seguridad:** respaldo y recuperación de la base de datos.

> Las funcionalidades anteriores representan el alcance previsto; su implementación dependerá del análisis de los datos y de los requisitos definitivos de la oficina.

## 🏗️ Arquitectura

El proyecto utilizará una arquitectura de escritorio basada en Electron, separando la interfaz de usuario del acceso a los datos.

```text
SistemaSegurosDesktop/
├── electron/
│   ├── main.ts
│   ├── preload.ts
│   ├── database/
│   ├── services/
│   └── repositories/
├── src/
│   ├── components/
│   ├── pages/
│   ├── hooks/
│   ├── services/
│   ├── types/
│   └── assets/
├── public/
├── package.json
└── README.md
```

La estructura es una propuesta inicial y se ajustará a la plantilla de Electron seleccionada.

### Flujo de funcionamiento

1. React presenta la interfaz y recibe las acciones del usuario.
2. El proceso `preload` expone funciones controladas mediante `contextBridge`.
3. El proceso principal de Electron ejecuta la lógica de negocio.
4. Los repositorios consultan o modifican la base de datos MySQL.
5. Los resultados se devuelven a la interfaz mediante canales IPC definidos.

La interfaz no accederá directamente a MySQL ni tendrá acceso irrestricto a las funciones de Node.js.

## ⚙️ Requisitos previos

Antes de ejecutar el proyecto, se recomienda contar con:

- Node.js y npm en versiones compatibles con la plantilla utilizada.
- MySQL Server 8.x instalado y configurado localmente.
- Git, si se utilizará control de versiones.
- Un editor de código como Visual Studio Code o IntelliJ IDEA.

## 📦 Instalación

### 1. Crear el proyecto

Si todavía no has creado la aplicación, ejecuta:

```bash
npm create @quick-start/electron@latest
```

Selecciona React y TypeScript cuando la herramienta solicite la configuración, y utiliza el nombre:

```text
sistema-seguros-desktop
```

### 2. Entrar al directorio

```bash
cd sistema-seguros-desktop
```

### 3. Instalar dependencias

```bash
npm install
```

### 4. Iniciar en modo desarrollo

```bash
npm run dev
```

Los comandos definitivos pueden variar según las opciones seleccionadas en la plantilla.

## 🗄️ Configuración de MySQL

1. Instalar y ejecutar MySQL Server.
2. Crear una base de datos para la aplicación.
3. Configurar las credenciales mediante variables de entorno o un mecanismo local protegido.
4. Implementar las tablas y migraciones de acuerdo con el modelo de datos aprobado.
5. Verificar la conexión desde el proceso principal de Electron.

Ejemplo inicial de creación de la base de datos:

```sql
CREATE DATABASE sistema_seguros
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;
```

**Importante:** las credenciales reales no deben guardarse en el repositorio ni exponerse en el código de React. La base de datos y las credenciales deben configurarse en cada equipo donde se instale la aplicación.

## 🔐 Seguridad

El proyecto seguirá estas recomendaciones:

- Mantener `contextIsolation: true`.
- Mantener `nodeIntegration: false`.
- Utilizar canales IPC específicos y validados.
- Validar los datos tanto en la interfaz como en el proceso principal.
- Evitar exponer consultas SQL arbitrarias al Renderer.
- Proteger las credenciales de conexión a MySQL.
- Registrar las operaciones importantes cuando sea necesario.
- Implementar copias de seguridad periódicas y procedimientos de restauración.

## 💾 Copias de seguridad

Como la información se almacenará localmente, las copias de seguridad son fundamentales.

Se prevé implementar:

- Generación de respaldos de la base de datos.
- Selección de una ubicación segura para guardar los archivos.
- Restauración controlada de respaldos.
- Validación de errores durante los procesos de respaldo y recuperación.

Se recomienda mantener copias adicionales en una unidad externa u otra ubicación segura, en lugar de depender exclusivamente del disco del equipo principal.

## 🛠️ Desarrollo

Las tareas de desarrollo se organizarán por etapas:

1. Analizar el archivo Excel y las reglas del negocio.
2. Diseñar el modelo relacional de MySQL.
3. Configurar la conexión y las migraciones de base de datos.
4. Construir la interfaz principal y la navegación.
5. Implementar los módulos administrativos.
6. Desarrollar la importación de datos históricos.
7. Incorporar reportes y copias de seguridad.
8. Ejecutar pruebas funcionales y validar la información.
9. Generar el instalador para Windows.

## 📦 Compilación y distribución

El proyecto utilizará la herramienta de empaquetado configurada por la plantilla de Electron para generar una versión distribuible de Windows.

Los comandos de compilación y empaquetado se documentarán cuando se confirme la configuración definitiva del proyecto.

## 🎯 Objetivo del proyecto

Disponer de una aplicación de escritorio que facilite el control de la operación diaria de la oficina, reduzca la duplicidad de información, mejore el seguimiento de las transacciones y permita consultar de forma organizada los datos administrativos y financieros.

## 📌 Estado del proyecto

**Fase inicial de diseño y desarrollo.**

Las entidades, los módulos definitivos, las reglas de negocio y el esquema de base de datos se establecerán a partir del análisis de la información existente y de los requisitos de la oficina.

## 👨‍💻 Autor

**Raúl Cudris**

Proyecto de software para la administración de seguros y trámites vehiculares.
