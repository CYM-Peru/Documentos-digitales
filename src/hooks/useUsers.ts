import { useState, useCallback, useEffect } from 'react'
import { apiUrl } from '@/lib/api-url'

interface UseUsersProps {
  status: string
  userRole?: string
}

export function useUsers({ status, userRole }: UseUsersProps) {
  const [users, setUsers] = useState<Array<{ id: string; name: string; email: string }>>([])

  // Load users from API
  const loadUsers = useCallback(async () => {
    try {
      const response = await fetch(apiUrl('/api/users'))
      if (!response.ok) {
        // If unauthorized, just don't load users
        if (response.status === 401 || response.status === 403) {
          return
        }
      }
      const data = await response.json()
      if (data.users) {
        setUsers(data.users)
      }
    } catch (error) {
      console.error('Error loading users:', error)
    }
  }, [])

  // Load users if user has permissions
  useEffect(() => {
    if (status === 'authenticated') {
      const canViewUsers = ['SUPER_ADMIN', 'ORG_ADMIN', 'STAFF', 'VERIFICADOR'].includes(userRole || '')
      if (canViewUsers) {
        loadUsers()
      }
    }
  }, [status, userRole, loadUsers])

  return {
    users,
    setUsers,
    loadUsers,
  }
}
