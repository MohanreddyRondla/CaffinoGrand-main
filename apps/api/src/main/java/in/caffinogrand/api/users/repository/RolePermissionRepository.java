package in.caffinogrand.api.users.repository;

import in.caffinogrand.api.users.domain.RolePermission;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface RolePermissionRepository extends JpaRepository<RolePermission, UUID> {
}
